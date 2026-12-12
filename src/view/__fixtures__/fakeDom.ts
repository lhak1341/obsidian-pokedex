// A windowed list in a scroller, as plain objects (no jsdom in
// vitest.config.ts): only what the Top row anchor reads. Item `i` is one row
// of `rowHeight` at `i * rowHeight` from the list's top; the list draws only
// the items whose top is within `drawAbove` px above the viewport down to its
// bottom, as a window would. Change `rowHeight` to re-lay it out. A
// selector other than `:scope > ${item}` throws, so a layout that passes the
// wrong one fails.
export function fakeScrollList(opts: {
	item: string;
	count: number;
	rowHeight: number;
	scrollTop: number;
	viewTop?: number;
	viewportHeight?: number;
	drawAbove?: number;
	hidden?: boolean;
}) {
	const { item, count, viewTop = 100, viewportHeight = 600, drawAbove = Infinity, hidden = false } = opts;
	const state = { rowHeight: opts.rowHeight, scrollTop: opts.scrollTop, scrolls: [] as number[] };
	const listTop = () => viewTop - state.scrollTop;
	const drawn = () => {
		const out: number[] = [];
		for (let i = 0; i < count; i++) {
			const top = i * state.rowHeight;
			if (top >= state.scrollTop - drawAbove && top < state.scrollTop + viewportHeight) out.push(i);
		}
		return out;
	};
	const element = (index: number) => ({
		dataset: { index: String(index) },
		getBoundingClientRect: () => {
			const top = listTop() + index * state.rowHeight;
			return { top, bottom: top + state.rowHeight };
		},
	});
	const all = `:scope > ${item}`;
	// A frame is a microtask: the loop waits for one, nothing else does.
	const win = { requestAnimationFrame: (cb: () => void) => void Promise.resolve().then(cb) };
	const list = {
		ownerDocument: { defaultView: win },
		getClientRects: () => (hidden ? [] : [{}]),
		getBoundingClientRect: () => ({ top: listTop() }),
		querySelectorAll(selector: string) {
			if (selector !== all) throw new Error(`unexpected selector ${selector}`);
			return drawn().map(element);
		},
		querySelector(selector: string) {
			const match = selector.startsWith(all) ? /^\[data-index="(\d+)"\]$/.exec(selector.slice(all.length)) : null;
			if (!match) throw new Error(`unexpected selector ${selector}`);
			const index = Number(match[1]);
			return drawn().includes(index) ? element(index) : null;
		},
	};
	const scroller = {
		getBoundingClientRect: () => ({ top: viewTop }),
		get scrollTop() {
			return state.scrollTop;
		},
		set scrollTop(value: number) {
			state.scrollTop = value;
			state.scrolls.push(value);
		},
	};
	return {
		state,
		list: list as unknown as HTMLElement,
		scroller: scroller as unknown as HTMLElement,
	};
}
