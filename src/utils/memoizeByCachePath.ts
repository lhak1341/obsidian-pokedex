// Memoizes a per-image computation by the image's cache path
// (`images/6-artwork.png`, from PokedexRepository.imagePathOf), not by its URL:
// an evicted image comes back under a new blob URL, so a URL key would
// recompute it and keep a dead entry for the old one. A rejection (a URL
// revoked before it loaded) is dropped, so the next URL for that path is
// tried. `compute` is injected so the rule is testable without a DOM
// (imageBounds.ts's contentScale passes its canvas decode).
//
// `held` is the same memo read synchronously: the settled result for a path,
// or undefined while there is none (T itself can be null). Sprite.svelte draws
// a sprite measured before in its first frame through it.
//
// Known gap: nothing clears this on clearRange/clearAll, so an image a
// Refresh re-downloads to the same path keeps its old result until restart.
// Only wrong if PokeAPI replaced that artwork; left as is (#21 grilling).
export interface MemoizedByCachePath<T> {
	(cachePath: string, url: string): Promise<T>;
	held(cachePath: string): T | undefined;
}

export function memoizeByCachePath<T>(compute: (url: string) => Promise<T>): MemoizedByCachePath<T> {
	const memo = new Map<string, Promise<T>>();
	const settled = new Map<string, T>();
	const ask = (cachePath: string, url: string): Promise<T> => {
		let pending = memo.get(cachePath);
		if (!pending) {
			const started = compute(url);
			pending = started;
			memo.set(cachePath, started);
			started.then(
				(result) => settled.set(cachePath, result),
				() => {
					if (memo.get(cachePath) === started) memo.delete(cachePath);
				},
			);
		}
		return pending;
	};
	return Object.assign(ask, { held: (cachePath: string) => settled.get(cachePath) });
}
