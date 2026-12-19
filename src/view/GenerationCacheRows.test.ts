import { describe, expect, it, vi } from "vitest";
import type { PortraitRender } from "../data/imageSet";
import type { GenerationCacheRepository } from "./GenerationCacheController";
import { GenerationCacheRows } from "./GenerationCacheRows";

const GEN1 = { id: 1, name: "Gen 1", start: 1, end: 3 };
const GEN7 = { id: 7, name: "Gen 7", start: 4, end: 6 };
const artwork = (): PortraitRender => "official-artwork";

type Status = { cached: number; total: number };
type RunResult = Awaited<ReturnType<GenerationCacheRepository["cacheRange"]>>;

function runResult(uncachedIds: number[] = []): RunResult {
	return { rows: [], failedIds: [], droppedForms: [], servedFromCache: true, uncachedIds };
}

// A promise a test settles by hand.
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

function makeRepository(overrides: Partial<GenerationCacheRepository> = {}): GenerationCacheRepository {
	return {
		getCacheStatus: vi.fn().mockResolvedValue({ cached: 0, total: 3 }),
		cacheRange: vi.fn().mockResolvedValue(runResult()),
		refreshRange: vi.fn().mockResolvedValue(runResult()),
		clearRange: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
}

// Which generations' statuses were read, in call order.
function readGens(repository: GenerationCacheRepository): number[] {
	return vi.mocked(repository.getCacheStatus).mock.calls.map(([gen]) => gen.id);
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("GenerationCacheRows", () => {
	it("attach re-reads the row's status and redraws it", async () => {
		const repository = makeRepository({ getCacheStatus: vi.fn().mockResolvedValue({ cached: 2, total: 3 }) });
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);
		const onChange = vi.fn();

		rows.attach(1, onChange);
		await settle();

		expect(readGens(repository)).toEqual([1]);
		expect(onChange).toHaveBeenCalled();
		expect(rows.row(1)).toEqual({ status: { cached: 2, total: 3 }, actionKind: "cache", busy: false, progress: null });
	});

	it("a Delete re-reads every row, since it can evict a Regional form another row counts", async () => {
		const repository = makeRepository();
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);

		expect(await rows.clear(7)).toEqual({ kind: "done" });

		expect(repository.clearRange).toHaveBeenCalledWith(GEN7);
		expect(readGens(repository).sort()).toEqual([1, 7]);
	});

	it("a Cache run re-reads only its own row", async () => {
		const repository = makeRepository();
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);

		expect(await rows.run(1)).toEqual({ kind: "done", action: "cache", uncached: 0 });

		expect(readGens(repository)).toEqual([1]);
	});

	it("a run reports what it couldn't store, under the action it started as", async () => {
		const repository = makeRepository({
			getCacheStatus: vi.fn().mockResolvedValue({ cached: 3, total: 3 }),
			refreshRange: vi.fn().mockResolvedValue(runResult([2])),
		});
		const rows = new GenerationCacheRows(repository, [GEN1], artwork);
		rows.attach(1, () => undefined);
		await settle();

		expect(await rows.run(1)).toEqual({ kind: "done", action: "refresh", uncached: 1 });
	});

	it("a failed Delete comes back failed and still re-reads every row", async () => {
		const repository = makeRepository({ clearRange: vi.fn().mockRejectedValue(new Error("disk error")) });
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);

		expect(await rows.clear(7)).toEqual({ kind: "failed" });

		expect(readGens(repository).sort()).toEqual([1, 7]);
		expect(rows.row(7).busy).toBe(false);
	});

	it("a failed Refresh comes back failed and re-reads its own row", async () => {
		const repository = makeRepository({
			getCacheStatus: vi.fn().mockResolvedValue({ cached: 3, total: 3 }),
			refreshRange: vi.fn().mockRejectedValue(new Error("disk error")),
		});
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);
		rows.attach(1, () => undefined);
		await settle();
		vi.mocked(repository.getCacheStatus).mockClear();

		expect(await rows.run(1)).toEqual({ kind: "failed", action: "refresh" });

		expect(readGens(repository)).toEqual([1]);
		expect(rows.row(1).busy).toBe(false);
	});

	it("a second click on a busy row starts nothing", async () => {
		const held = deferred<RunResult>();
		const repository = makeRepository({ cacheRange: vi.fn().mockReturnValue(held.promise) });
		const rows = new GenerationCacheRows(repository, [GEN1], artwork);

		const first = rows.run(1);
		const second = rows.run(1);
		const deletion = rows.clear(1);
		// Counted before the held run is let go, so a missing guard fails here.
		expect(vi.mocked(repository.cacheRange).mock.calls.length).toBe(1);
		expect(vi.mocked(repository.clearRange).mock.calls.length).toBe(0);
		held.resolve(runResult());

		expect(await second).toEqual({ kind: "busy" });
		expect(await deletion).toEqual({ kind: "busy" });
		expect(await first).toEqual({ kind: "done", action: "cache", uncached: 0 });
	});

	it("holds a run's progress, so a redraw mid-run keeps the progress line", async () => {
		const held = deferred<RunResult>();
		let report: ((loaded: number, total: number) => void) | undefined;
		const repository = makeRepository({
			cacheRange: vi.fn((_gen, _render, onProgress?: (loaded: number, total: number) => void) => {
				report = onProgress;
				return held.promise;
			}),
		});
		const rows = new GenerationCacheRows(repository, [GEN1], artwork);
		const onChange = vi.fn();
		rows.attach(1, onChange);

		const run = rows.run(1);
		report?.(1, 3);

		expect(rows.row(1)).toEqual({ status: null, actionKind: "cache", busy: true, progress: { kind: "cache", loaded: 1, total: 3 } });
		held.resolve(runResult());
		await run;
		expect(rows.row(1).progress).toBe(null);
		expect(rows.row(1).busy).toBe(false);
	});

	it("re-reads after another row's Delete and refreshAll skip a busy row, whose own final read comes later", async () => {
		const held = deferred<RunResult>();
		const repository = makeRepository({ cacheRange: vi.fn().mockReturnValue(held.promise) });
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);

		const run = rows.run(1);
		await rows.clear(7);
		rows.refreshAll();
		await settle();

		expect(readGens(repository)).toEqual([7, 7]);
		held.resolve(runResult());
		await run;
		expect(readGens(repository)).toEqual([7, 7, 1]);
	});

	it("refreshAll re-reads every row, for a Sprite style switch", async () => {
		const repository = makeRepository();
		let render: PortraitRender = "official-artwork";
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], () => render);

		render = "home";
		rows.refreshAll();
		await settle();

		expect(vi.mocked(repository.getCacheStatus).mock.calls.map(([gen, r]) => [gen.id, r])).toEqual([
			[1, "home"],
			[7, "home"],
		]);
	});

	it("of overlapping status reads, the latest started wins", async () => {
		const older = deferred<Status>();
		const newer = deferred<Status>();
		const repository = makeRepository({
			getCacheStatus: vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise),
		});
		const rows = new GenerationCacheRows(repository, [GEN1], artwork);

		rows.refreshAll(); // say, another row's Delete
		rows.refreshAll(); // then a Sprite style switch
		newer.resolve({ cached: 0, total: 3 });
		await settle();
		older.resolve({ cached: 3, total: 3 });
		await settle();

		expect(rows.row(1).status).toEqual({ cached: 0, total: 3 });
	});

	it("detach cancels the row's run, which comes back cancelled", async () => {
		const held = deferred<RunResult>();
		let isCancelled: (() => boolean) | undefined;
		const repository = makeRepository({
			cacheRange: vi.fn((_gen, _render, _onProgress, cancelled?: () => boolean) => {
				isCancelled = cancelled;
				return held.promise;
			}),
		});
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);
		const detach = rows.attach(1, () => undefined);

		const run = rows.run(1);
		expect(isCancelled?.()).toBe(false);
		detach();
		expect(isCancelled?.()).toBe(true);
		held.resolve(runResult([1, 2]));

		expect(await run).toEqual({ kind: "cancelled" });
	});

	it("an old render's detach after the new render attached keeps the new redraw", async () => {
		const repository = makeRepository();
		const rows = new GenerationCacheRows(repository, [GEN1], artwork);
		const oldDetach = rows.attach(1, () => undefined);
		const redraw = vi.fn();
		rows.attach(1, redraw);
		await settle();
		redraw.mockClear();

		oldDetach();
		rows.refreshAll();
		await settle();

		expect(redraw).toHaveBeenCalled();
	});

	it("cancelAll cancels every row's run, for the tab hiding", async () => {
		const held = deferred<RunResult>();
		const flags: (() => boolean)[] = [];
		const repository = makeRepository({
			cacheRange: vi.fn((_gen, _render, _onProgress, cancelled?: () => boolean) => {
				if (cancelled) flags.push(cancelled);
				return held.promise;
			}),
		});
		const rows = new GenerationCacheRows(repository, [GEN1, GEN7], artwork);

		const runs = [rows.run(1), rows.run(7)];
		rows.cancelAll();
		held.resolve(runResult());

		expect(flags.map((f) => f())).toEqual([true, true]);
		expect(await Promise.all(runs)).toEqual([{ kind: "cancelled" }, { kind: "cancelled" }]);
	});
});
