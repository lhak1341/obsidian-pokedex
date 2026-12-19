import type { Generation } from "../data/constants";
import type { PortraitRender } from "../data/imageSet";
import { GenerationCacheController, type GenerationCacheRepository } from "./GenerationCacheController";

// What one Generation row (CONTEXT.md) draws: its status and the action its
// button offers (the controller's), whether a Cache, Refresh or Delete is
// running, and a Cache or Refresh run's progress. The tab disables both
// buttons while busy and redraws from this on every onChange, so a re-read
// another row starts never wipes a running row's progress line.
export interface GenerationRowState {
	status: { cached: number; total: number } | null;
	actionKind: "cache" | "refresh";
	busy: boolean;
	progress: { kind: "cache" | "refresh"; loaded: number; total: number } | null;
}

// busy: the row was already running something, so nothing started (a write
// isn't safe to repeat, and `disabled` is drawn after the click event).
// cancelled: the tab hid or the row was torn down mid-run; no Notice, since
// the next open re-reads the real count.
export type GenerationRunResult =
	| { kind: "done"; action: "cache" | "refresh"; uncached: number }
	| { kind: "failed"; action: "cache" | "refresh" }
	| { kind: "cancelled" }
	| { kind: "busy" };

export type GenerationClearResult = { kind: "done" } | { kind: "failed" } | { kind: "busy" };

interface Row {
	controller: GenerationCacheController;
	busy: boolean;
	progress: GenerationRowState["progress"];
	// The running Cache or Refresh's flag; detach and cancelAll set it.
	run: { cancelled: boolean } | null;
	onChange: (() => void) | null;
}

// Owns the Settings tab's Generation rows: one GenerationCacheController per
// generation and the rules that cross rows, which the tab's Obsidian-bound
// closures can't test. Plain, non-reactive, one instance per settings tab
// (outliving every update() re-render); the tab keeps the buttons,
// descriptions and Notices (see TeamLoadState and PokedexLoadState, the same
// split for the view's screens).
//
// Which rows re-read their status:
// - its own, when a row is attached (each render) and when its Cache or
//   Refresh ends, done, cancelled or failed: a Refresh evicts and re-stores
//   only what its own row counts (ADR-0006, addendum 4);
// - every row, after any Delete, done or failed: a Delete can evict a
//   Regional form another row counts (Delete Gen 7 lowers Gen 1's count), and
//   a failed one may have evicted part of it already;
// - every row, on refreshAll (a Sprite style switch changes which large
//   images count as cached).
// A busy row is skipped by the last two: its own final read comes later. Of
// overlapping reads for one row, the latest started wins (the controller's
// refreshStatus).
//
// Status reads are not caught: getCacheStatus swallows each id's failure
// (mapWithConcurrency), so it doesn't reject. Cache, Refresh and Delete can
// (the cache store's remove and listFilesIn reject), and come back as a
// failed result.
export class GenerationCacheRows {
	private rows = new Map<number, Row>();

	constructor(repository: GenerationCacheRepository, generations: readonly Generation[], render: () => PortraitRender) {
		for (const generation of generations) {
			this.rows.set(generation.id, {
				controller: new GenerationCacheController(repository, generation, render),
				busy: false,
				progress: null,
				run: null,
				onChange: null,
			});
		}
	}

	row(genId: number): GenerationRowState {
		const row = this.get(genId);
		return { status: row.controller.status, actionKind: row.controller.actionKind, busy: row.busy, progress: row.progress };
	}

	// A render of the row: onChange redraws it. Re-reads its status, unless a
	// run's own final read is still to come. The returned detach (the render's
	// cleanup) cancels the row's run, as the row it was started from is gone.
	attach(genId: number, onChange: () => void): () => void {
		const row = this.get(genId);
		row.onChange = onChange;
		if (!row.busy) void this.reread(row);
		return () => {
			// A re-render may attach its new row before the old one's cleanup runs.
			if (row.onChange === onChange) row.onChange = null;
			if (row.run) row.run.cancelled = true;
		};
	}

	async run(genId: number): Promise<GenerationRunResult> {
		const row = this.get(genId);
		if (row.busy) return { kind: "busy" };
		const action = row.controller.actionKind;
		const run = { cancelled: false };
		row.busy = true;
		row.run = run;
		this.notify(row);
		let uncached: number | null = null;
		try {
			uncached = await row.controller.run(
				(loaded, total) => {
					row.progress = { kind: action, loaded, total };
					this.notify(row);
				},
				() => run.cancelled,
			);
		} catch {
			// The controller re-reads only after a run that resolved.
			await row.controller.refreshStatus();
		}
		row.busy = false;
		row.run = null;
		row.progress = null;
		this.notify(row);
		if (uncached === null) return { kind: "failed", action };
		return run.cancelled ? { kind: "cancelled" } : { kind: "done", action, uncached };
	}

	async clear(genId: number): Promise<GenerationClearResult> {
		const row = this.get(genId);
		if (row.busy) return { kind: "busy" };
		row.busy = true;
		this.notify(row);
		let failed = false;
		try {
			// Re-reads this row's status once cleared.
			await row.controller.clear();
		} catch {
			failed = true;
		}
		row.busy = false;
		this.notify(row);
		await Promise.all([...this.rows.values()].filter((other) => !other.busy && (failed || other !== row)).map((other) => this.reread(other)));
		return failed ? { kind: "failed" } : { kind: "done" };
	}

	refreshAll(): void {
		for (const row of this.rows.values()) if (!row.busy) void this.reread(row);
	}

	// Settings closed or the tab switched: stops every Cache or Refresh in
	// flight, so a stale run doesn't race a fresh one after reopening. A Delete
	// has no cancel (clearRange is a bounded local sweep, not a fetch loop).
	cancelAll(): void {
		for (const row of this.rows.values()) if (row.run) row.run.cancelled = true;
	}

	private async reread(row: Row): Promise<void> {
		await row.controller.refreshStatus();
		this.notify(row);
	}

	private notify(row: Row): void {
		row.onChange?.();
	}

	private get(genId: number): Row {
		const row = this.rows.get(genId);
		if (!row) throw new Error(`No Generation row for generation ${genId}`);
		return row;
	}
}
