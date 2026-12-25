// The persistence port PokedexRepository stores images through, so swapping the
// store (the disk folder became IndexedDB in ADR-0011) is not a repository
// change. Keys are the relative cache paths cachePaths.ts builds
// (`images/1-sprite.png`), beside what older versions stored; a store never
// interprets them beyond that.
//
// IndexedDbCacheStore (production, ADR-0011) implements it; MemoryCacheStore
// (src/data/__fixtures__/fakes.ts) is the test store.
export interface CacheStore {
	// Raw bytes; null for a missing or unreadable entry: a miss, never a throw.
	// How an image is shown (a blob URL, made by the repository's ImageMemory) is
	// the caller's business, not the store's.
	readBinary(key: string): Promise<ArrayBuffer | null>;
	writeBinary(key: string, buffer: ArrayBuffer): Promise<void>;
	// Every key stored, and the removal of some, for
	// PokedexRepository.removeOldRecords(). Both reject when they fail.
	keys(): Promise<string[]>;
	remove(keys: string[]): Promise<void>;
	// Every entry. PokedexRepository.clearAll() is the only caller that should
	// reach this — it also drops the images in memory (see src/data/CLAUDE.md).
	clear(): Promise<void>;
}
