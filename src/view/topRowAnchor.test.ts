import { describe, expect, it } from "vitest";
import { fakeScrollList } from "./__fixtures__/fakeDom";
import { keepTopRow, MAX_TOP_ROW_PASSES, settleTopRow, type TopRowIo, type TopRowState, topRowState } from "./topRowAnchor";

describe("keepTopRow", () => {
	// 45px rows scrolled to 1000 under a viewport at 100: row 22 (990-1035)
	// is the first whose bottom is below the viewport's top, 10px scrolled past.
	const scrolled = (drawAbove = Infinity) =>
		fakeScrollList({ item: "tr[data-index]", count: 100, rowHeight: 45, scrollTop: 1000, drawAbove });

	it("puts the row that was at the top back at its offset after a re-layout", async () => {
		const fake = scrolled();
		const done = keepTopRow(topRowState(), { list: () => fake.list, scroller: () => fake.scroller, item: "tr[data-index]", rowTop: () => 0 });
		fake.state.rowHeight = 33;
		expect(await done).toBe("settled");
		// Row 22 starts at 726 now; 10px past the viewport's top puts it at 736.
		expect(fake.state.scrolls).toEqual([736]);
	});

	it("places a row the window no longer draws by the layout's row arithmetic", async () => {
		const fake = scrolled(100);
		const rowTops: number[] = [];
		const done = keepTopRow(topRowState(), {
			list: () => fake.list,
			scroller: () => fake.scroller,
			item: "tr[data-index]",
			rowTop: (index) => (rowTops.push(index), index * fake.state.rowHeight),
		});
		fake.state.rowHeight = 33;
		expect(await done).toBe("settled");
		expect(rowTops).toEqual([22]);
		expect(fake.state.scrolls).toEqual([736]);
	});

	it("keeps nothing while the list is hidden", async () => {
		const fake = fakeScrollList({ item: ".card-tile", count: 100, rowHeight: 45, scrollTop: 1000, hidden: true });
		const outcome = await keepTopRow(topRowState(), { list: () => fake.list, scroller: () => fake.scroller, item: ".card-tile", rowTop: () => 0 });
		expect(outcome).toBe("none");
		expect(fake.state.scrolls).toEqual([]);
	});

	it("keeps nothing at the top of the list, where every layout agrees", async () => {
		const fake = fakeScrollList({ item: ".card-tile", count: 100, rowHeight: 45, scrollTop: 0 });
		const outcome = await keepTopRow(topRowState(), { list: () => fake.list, scroller: () => fake.scroller, item: ".card-tile", rowTop: () => 0 });
		expect(outcome).toBe("none");
		expect(fake.state.scrolls).toEqual([]);
	});
});

describe("settleTopRow", () => {
	type Reading = ReturnType<TopRowIo["read"]>;
	// Hands out the readings in turn (the last one repeats) and records every
	// read and scroll; layout is never waited for.
	function fakeIo(readings: Reading[], rowTop: (index: number) => number = () => 0) {
		const reads: number[] = [];
		const scrolls: number[] = [];
		const io: TopRowIo = {
			read: (index) => {
				reads.push(index);
				return readings[Math.min(reads.length - 1, readings.length - 1)];
			},
			rowTop,
			scrollBy: (delta) => scrolls.push(delta),
			nextLayout: () => Promise.resolve(),
		};
		return { io, reads, scrolls };
	}
	const anchor = { index: 40, offset: 10 };
	const drawnAt = (itemTop: number): Reading => ({ viewTop: 100, listTop: -5000, itemTop });

	it("scrolls the drawn row back to its offset, and settles once it is within a pixel", async () => {
		const { io, scrolls } = fakeIo([drawnAt(150), drawnAt(110.4)]);
		expect(await settleTopRow({ run: 0, pending: null }, anchor, io)).toBe("settled");
		expect(scrolls).toEqual([40]);
	});

	it("scrolls nothing when the row is already within a pixel", async () => {
		const { io, scrolls } = fakeIo([drawnAt(110.6)]);
		expect(await settleTopRow({ run: 0, pending: null }, anchor, io)).toBe("settled");
		expect(scrolls).toEqual([]);
	});

	it("places an undrawn row by the row arithmetic, and settles only once it is drawn", async () => {
		const rowTops: number[] = [];
		const { io, reads, scrolls } = fakeIo(
			[{ viewTop: 100, listTop: -5000, itemTop: null }, drawnAt(110)],
			(index) => (rowTops.push(index), 5110),
		);
		expect(await settleTopRow({ run: 0, pending: null }, anchor, io)).toBe("settled");
		// The row arithmetic already put it at the offset: it still scrolls (by 0)
		// and reads again, since only a drawn row shows where it really is.
		expect(rowTops).toEqual([40]);
		expect(scrolls).toEqual([0]);
		expect(reads.length).toBe(2);
	});

	it("gives up after the last pass when the row keeps moving", async () => {
		const { io, scrolls } = fakeIo([drawnAt(160)]);
		expect(await settleTopRow({ run: 0, pending: null }, anchor, io)).toBe("capped");
		expect(scrolls).toEqual(Array.from({ length: MAX_TOP_ROW_PASSES }, () => 50));
	});

	it("stops when there is no list to read", async () => {
		const { io, scrolls } = fakeIo([null]);
		expect(await settleTopRow({ run: 0, pending: null }, anchor, io)).toBe("stopped");
		expect(scrolls).toEqual([]);
	});

	it("stops an older run when a newer one starts on the same state", async () => {
		const state: TopRowState = { run: 0, pending: null };
		const older = fakeIo([drawnAt(150), drawnAt(110)]);
		const newer = fakeIo([drawnAt(90), drawnAt(110)]);
		const results = await Promise.all([settleTopRow(state, anchor, older.io), settleTopRow(state, anchor, newer.io)]);
		expect(results).toEqual(["stopped", "settled"]);
		expect(older.scrolls).toEqual([]);
		expect(newer.scrolls).toEqual([-20]);
	});

	it("keeps an older run's anchor while it is pending, and drops it once a run settles", async () => {
		const state: TopRowState = { run: 0, pending: null };
		const older = fakeIo([drawnAt(150)]);
		const newer = fakeIo([drawnAt(150), drawnAt(110)]);
		const results = await Promise.all([
			settleTopRow(state, anchor, older.io),
			settleTopRow(state, { index: 272, offset: -63 }, newer.io),
		]);
		expect(results).toEqual(["stopped", "settled"]);
		// The newer run put back the older anchor (row 40 at 10px), not its own.
		expect(newer.reads).toEqual([40, 40]);
		expect(newer.scrolls).toEqual([40]);
		expect(state.pending).toBeNull();
		const next = fakeIo([drawnAt(37)]);
		expect(await settleTopRow(state, { index: 272, offset: -63 }, next.io)).toBe("settled");
		expect(next.reads).toEqual([272]);
	});

	it("leaves the anchor pending when a superseded run ends, for a third change", async () => {
		// Older stops while middle still waits for its layout; a third change then
		// starts before middle settles and must still get the older anchor.
		const state: TopRowState = { run: 0, pending: null };
		const older = fakeIo([drawnAt(150)]);
		let release = () => {};
		const middle = fakeIo([drawnAt(150)]);
		middle.io.nextLayout = () => new Promise<void>((resolve) => (release = resolve));
		const olderDone = settleTopRow(state, anchor, older.io);
		const middleDone = settleTopRow(state, { index: 500, offset: 0 }, middle.io);
		expect(await olderDone).toBe("stopped");
		const third = fakeIo([drawnAt(110)]);
		const thirdDone = settleTopRow(state, { index: 900, offset: 0 }, third.io);
		release();
		expect(await middleDone).toBe("stopped");
		expect(await thirdDone).toBe("settled");
		expect(third.reads).toEqual([40]);
	});
});
