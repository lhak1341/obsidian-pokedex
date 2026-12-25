import type { DataAdapter } from "obsidian";
import { vi } from "vitest";
import type { CacheStore } from "../CacheStore";
import type { NamedPart, PackRecords } from "../DataPack";
import type { ObjectUrls } from "../ImageMemory";
import { type ImageExceptions, PACK_PARTS, type PackParts } from "../packParts";
import { PokeApiClient } from "../PokeApiClient";

// A Data pack of the records a test states, every other part empty. Its rows are
// makePackRow's (rows.ts).
export function fixturePack({ imageExceptions = {}, ...parts }: Partial<PackParts> & { imageExceptions?: ImageExceptions } = {}): PackRecords {
	const all = { ...(Object.fromEntries(PACK_PARTS.map((part) => [part, []])) as unknown as PackParts), ...parts };
	return {
		records: (part) => all[part],
		recordsNamed: <Part extends NamedPart>(part: Part, pokemonName: string) =>
			(all[part] as [string, ...unknown[]][]).filter(([name]) => name === pokemonName) as PackParts[Part],
		imageExceptions,
	};
}

// In-memory DataAdapter for code that touches vault files directly (today
// only legacyDiskCache.ts's one-time delete of the old cache folder, whose
// test seeds it with mkdir/write). Typed as Partial<DataAdapter> and cast,
// rather than implementing Obsidian's full adapter interface.
export function createFakeDataAdapter(): DataAdapter {
	const files = new Map<string, string>();
	const folders = new Set<string>();

	const adapter: Partial<DataAdapter> = {
		async exists(path) {
			return files.has(path) || folders.has(path);
		},
		async write(path, data) {
			files.set(path, data);
		},
		async mkdir(path) {
			folders.add(path);
		},
		async rmdir(path, recursive) {
			folders.delete(path);
			if (recursive) {
				const prefix = `${path}/`;
				for (const p of [...files.keys()]) if (p.startsWith(prefix)) files.delete(p);
				for (const p of [...folders]) if (p.startsWith(prefix)) folders.delete(p);
			}
		},
	};

	return adapter as DataAdapter;
}

// The test CacheStore: repository and load-state tests run against this,
// since the production IndexedDbCacheStore has no IndexedDB under vitest.
export class MemoryCacheStore implements CacheStore {
	private entries = new Map<string, ArrayBuffer>();

	async readBinary(key: string): Promise<ArrayBuffer | null> {
		return this.entries.get(key) ?? null;
	}

	async writeBinary(key: string, buffer: ArrayBuffer): Promise<void> {
		this.entries.set(key, buffer);
	}

	// Not part of the port, like listFilesIn: how a test checks what is stored.
	async exists(key: string): Promise<boolean> {
		return this.entries.has(key);
	}

	async keys(): Promise<string[]> {
		return [...this.entries.keys()];
	}

	async remove(keys: string[]): Promise<void> {
		for (const key of keys) this.entries.delete(key);
	}

	async listFilesIn(dir: string): Promise<string[]> {
		const prefix = `${dir}/`;
		return [...this.entries.keys()].filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"));
	}

	async clear(): Promise<void> {
		this.entries.clear();
	}
}

// Subclasses PokeApiClient (rather than a standalone object) so it satisfies
// PokedexRepository's constructor type without any interface change there.
export class FakePokeApiClient extends PokeApiClient {
	failImage = false;
	// Bytes per fetched image; the image-memory budget tests raise it.
	imageSize = 4;

	fetchImageBinary = vi.fn(async (_url: string): Promise<ArrayBuffer> => {
		if (this.failImage) throw new Error("fake failure fetching image");
		return new ArrayBuffer(this.imageSize);
	});
}

// Stands in for URL.createObjectURL/revokeObjectURL. `log` records each call
// as it happens, so a test can show an eviction revoked its URL at eviction
// time rather than at a later clear; `live` is every URL not yet revoked, and
// `peakLiveBytes` the most bytes they ever held at once.
export class RecordingObjectUrls implements ObjectUrls {
	log: string[] = [];
	live = new Map<string, Blob>();
	peakLiveBytes = 0;
	private next = 0;

	create = vi.fn((blob: Blob): string => {
		const url = `blob:fake/${this.next++}`;
		this.live.set(url, blob);
		this.log.push(`create ${url}`);
		this.peakLiveBytes = Math.max(this.peakLiveBytes, this.liveBytes());
		return url;
	});

	revoke = vi.fn((url: string): void => {
		this.live.delete(url);
		this.log.push(`revoke ${url}`);
	});

	liveBytes(): number {
		let total = 0;
		for (const blob of this.live.values()) total += blob.size;
		return total;
	}
}
