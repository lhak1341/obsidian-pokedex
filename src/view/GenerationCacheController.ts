import type { Generation } from "../data/constants";
import type { PortraitRender } from "../data/imageSet";
import type { PokedexRepository } from "../data/PokedexRepository";

// The 4 repository methods the Settings tab's per-generation cache/refresh/
// delete buttons drive — narrowed from the full PokedexRepository so this
// class's own tests can stub just these, rather than standing up a real
// repository/disk-cache/network-fake stack to exercise orchestration logic
// that never actually touches caching or network behavior itself.
export type GenerationCacheRepository = Pick<
	PokedexRepository,
	"getCacheStatus" | "cacheRange" | "refreshRange" | "clearRange"
>;

// Owns one Generation row's (CONTEXT.md) cache status and which action
// (cache vs. refresh) its action button performs, and talks to the
// repository. Plain, non-reactive (same shape as PokedexLoadState). The rules
// that cross rows (who re-reads after a Delete, busy, cancelling, failure
// results) are GenerationCacheRows', which holds one of these per
// generation; presentation stays the Settings tab's.
export class GenerationCacheController {
	status: { cached: number; total: number } | null = null;

	// `render` is read on every call, not captured: a Sprite style switch
	// changes which large images count as cached (see getCacheStatus) and
	// which ones a run stores, with the settings tab still open.
	constructor(
		private repository: GenerationCacheRepository,
		private generation: Generation,
		private render: () => PortraitRender,
	) {}

	// No status yet fetched defaults to "cache" (download icon), same as the
	// pre-extraction code's `isFullyCached = false` initial value — there's
	// nothing worth refreshing until we know something's cached at all.
	get actionKind(): "cache" | "refresh" {
		if (!this.status) return "cache";
		return this.status.total > 0 && this.status.cached === this.status.total ? "refresh" : "cache";
	}

	// Of overlapping reads, the latest started wins: a read GenerationCacheRows
	// starts for another row's Delete can land after a later one (a Sprite
	// style switch's) and would leave the older count.
	private reads = 0;

	async refreshStatus(): Promise<void> {
		const read = ++this.reads;
		const status = await this.repository.getCacheStatus(this.generation, this.render());
		if (read === this.reads) this.status = status;
	}

	// Resolves how many ids the run couldn't store (CacheRunResult's
	// uncachedIds), for the caller's Notice. The status it refreshes stays
	// below the total then, so the button keeps offering Cache.
	async run(
		onProgress?: (loaded: number, total: number) => void,
		isCancelled?: () => boolean,
	): Promise<number> {
		const result =
			this.actionKind === "refresh"
				? await this.repository.refreshRange(this.generation, this.render(), onProgress, isCancelled)
				: await this.repository.cacheRange(this.generation, this.render(), onProgress, isCancelled);
		await this.refreshStatus();
		return result.uncachedIds.length;
	}

	async clear(): Promise<void> {
		await this.repository.clearRange(this.generation);
		await this.refreshStatus();
	}
}
