import { mimeOf } from "./mime";

// URL.createObjectURL/revokeObjectURL, injected so repository tests can record
// each call as it happens (RecordingObjectUrls in __fixtures__/fakes.ts).
export interface ObjectUrls {
	create(blob: Blob): string;
	revoke(url: string): void;
}

export const browserObjectUrls: ObjectUrls = {
	create: (blob) => URL.createObjectURL(blob),
	revoke: (url) => URL.revokeObjectURL(url),
};

// Bytes of budgeted images held at once. Official artwork runs ~50-200 KB per
// PNG, so this keeps a few dozen detail screens' worth (3 budgeted images
// each). Unmeasured on a phone yet: #18's device check 3 settles it.
export const IMAGE_MEMORY_BUDGET_BYTES = 16 * 1024 * 1024;

interface Held {
	// The cache path a read finds this URL under, or null once a clear forgot it.
	path: string | null;
	bytes: number;
	budgeted: boolean;
}

// The session's in-memory images, as blob URLs over the bytes a CacheStore
// returned. Looked up by cache path (`images/25-artwork.png`).
//
// A budgeted image sits in an LRU bounded in bytes: making room evicts the
// least recently used one and revokes its URL there and then. A resident one
// (`budgeted: false`) is never evicted to make room. Revoking happens in two
// places only, making room and dispose (ADR-0028): a revoked URL never loads
// again in a new <img> (probed in Obsidian), and a long-lived view keeps the
// URLs it was handed (table rows, the hover preview, dex nav, an open detail
// screen whose panels remount). So a cache clear only forgets a path: the next
// read makes a new URL, while the old one keeps loading and keeps its place
// in the LRU, revoked by a later budget squeeze if budgeted, else at dispose.
export class ImageMemory {
	// Every URL not yet revoked, by URL; Map order is recency, oldest first.
	// get() moves a hit to the end.
	private held = new Map<string, Held>();
	private urlByPath = new Map<string, string>();
	private budgetedBytes = 0;

	constructor(
		private urls: ObjectUrls,
		private budgetBytes: number,
	) {}

	get(path: string): string | undefined {
		const url = this.urlByPath.get(path);
		const entry = url === undefined ? undefined : this.held.get(url);
		if (url === undefined || !entry) return undefined;
		this.held.delete(url);
		this.held.set(url, entry);
		return url;
	}

	has(path: string): boolean {
		return this.urlByPath.has(path);
	}

	// Returns the URL to show. A path already held keeps its URL, since a
	// caller may already be displaying it. Room is made before the new URL is
	// created, so the budget holds at every moment, not just between calls. A
	// single image larger than the whole budget is still held (alone), since
	// the caller is about to show it.
	put(path: string, buffer: ArrayBuffer, budgeted: boolean): string {
		const existing = this.get(path);
		if (existing) return existing;
		const bytes = buffer.byteLength;
		if (budgeted) this.makeRoom(bytes);
		const url = this.urls.create(new Blob([buffer], { type: mimeOf(path) }));
		this.held.set(url, { path, bytes, budgeted });
		this.urlByPath.set(path, url);
		if (budgeted) this.budgetedBytes += bytes;
		return url;
	}

	private makeRoom(incoming: number): void {
		for (const [url, entry] of this.held) {
			if (this.budgetedBytes + incoming <= this.budgetBytes) return;
			if (entry.budgeted) this.revoke(url);
		}
	}

	private revoke(url: string): void {
		const entry = this.held.get(url);
		if (!entry) return;
		this.held.delete(url);
		if (entry.path !== null) this.urlByPath.delete(entry.path);
		if (entry.budgeted) this.budgetedBytes -= entry.bytes;
		this.urls.revoke(url);
	}

	// A cache clear's half: the next read of this path misses and makes a new
	// URL; the URL already handed out stays live (see the class comment).
	forget(path: string): void {
		const url = this.urlByPath.get(path);
		if (url === undefined) return;
		this.urlByPath.delete(path);
		const entry = this.held.get(url);
		if (entry) entry.path = null;
	}

	forgetAll(): void {
		for (const path of [...this.urlByPath.keys()]) this.forget(path);
	}

	// Revokes every URL still live, forgotten ones included. For the plugin's
	// unload, once no view can show one.
	dispose(): void {
		for (const url of [...this.held.keys()]) this.revoke(url);
	}

	// The cache path behind a URL this memory handed out, while a read would
	// still return that URL: null once revoked or forgotten.
	pathOf(url: string): string | null {
		return this.held.get(url)?.path ?? null;
	}
}
