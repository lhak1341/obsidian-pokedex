import type { DataAdapter } from "obsidian";
import { vi } from "vitest";
import type { CacheStore } from "../CacheStore";
import type { NamedPart, PackRecords } from "../DataPack";
import type { ObjectUrls } from "../ImageMemory";
import { type ImageExceptions, PACK_PARTS, type PackParts } from "../packParts";
import { PokeApiClient } from "../PokeApiClient";
import type { RawAbility, RawEvolutionChain, RawItem, RawMove, RawPokemon, RawPokemonForm, RawSpecies } from "../types";
import frozenBulbasaur from "./bulbasaur.json";

// The bulbasaur fixture in the shape PokeAPI serves now. The frozen response
// predates the past_* lists. Values as served 2026-12.
export const bulbasaur: RawPokemon = {
	...(frozenBulbasaur as unknown as Omit<RawPokemon, "past_stats" | "past_types" | "past_abilities">),
	past_stats: [
		{
			generation: { name: "generation-i", url: "https://pokeapi.co/api/v2/generation/1/" },
			stats: [{ base_stat: 65, effort: 0, stat: { name: "special", url: "https://pokeapi.co/api/v2/stat/9/" } }],
		},
	],
	past_types: [],
	past_abilities: [
		{
			generation: { name: "generation-iv", url: "https://pokeapi.co/api/v2/generation/4/" },
			abilities: [{ ability: null, is_hidden: true, slot: 3 }],
		},
	],
};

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
	private entries = new Map<string, string | ArrayBuffer>();

	async readJson<T>(key: string): Promise<T | null> {
		const content = this.entries.get(key);
		return typeof content === "string" ? (JSON.parse(content) as T) : null;
	}

	// Stored serialized (IndexedDB structured-clones), so a caller mutating
	// what it wrote or read can never alias the stored entry.
	async writeJson(key: string, data: unknown): Promise<void> {
		this.entries.set(key, JSON.stringify(data));
	}

	async readBinary(key: string): Promise<ArrayBuffer | null> {
		const content = this.entries.get(key);
		return content instanceof ArrayBuffer ? content : null;
	}

	async writeBinary(key: string, buffer: ArrayBuffer): Promise<void> {
		this.entries.set(key, buffer);
	}

	// Not part of the port, like remove and listFilesIn: how a test sets up or
	// checks what is stored.
	async exists(key: string): Promise<boolean> {
		return this.entries.has(key);
	}

	async remove(key: string): Promise<void> {
		this.entries.delete(key);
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
// Images only: every other fetch fails, since Pokémon data comes from the Data
// pack, and is a mock so a test can check nothing asked.
export class FakePokeApiClient extends PokeApiClient {
	fetchPokemon = notServed<RawPokemon>();
	fetchSpecies = notServed<RawSpecies>();
	fetchPokemonForm = notServed<RawPokemonForm>();
	fetchEvolutionChain = notServed<RawEvolutionChain>();
	fetchAbility = notServed<RawAbility>();
	fetchItem = notServed<RawItem>();
	fetchMove = notServed<RawMove>();

	failImage = false;
	// Bytes per fetched image; the image-memory budget tests raise it.
	imageSize = 4;

	fetchImageBinary = vi.fn(async (_url: string): Promise<ArrayBuffer> => {
		if (this.failImage) throw new Error("fake failure fetching image");
		return new ArrayBuffer(this.imageSize);
	});
}

function notServed<T>() {
	return vi.fn((key: string | number): Promise<T> => Promise.reject(new Error(`the fake serves no record: ${key}`)));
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
