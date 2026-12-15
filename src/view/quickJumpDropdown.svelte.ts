import { getContext, onMount } from "svelte";
import type { PokedexTableRow } from "../data/types";
import { type QuickJumpItem, quickJumpItems, stepQuickJumpNav, type TypeFilterState } from "../utils/quickJump";
import { LEAF_COMMANDS_CONTEXT, type LeafCommandRegistry } from "./LeafCommandRegistry";

// Shared by QuickSearch (detail screen), FilterBar's own search box (browse
// table) and TeamQuickAdd (Team screen) — all wrap
// quickJumpItems/stepQuickJumpNav with the same open/activeIndex state, DOM
// event wiring, and the Cmd/Ctrl+Shift+L leaf hotkey's focus handler. The
// callers diverge only on what "search text" is bound to (QuickSearch and
// TeamQuickAdd own an ephemeral local string; FilterBar's is filters.search,
// also the table's own live filter) and on the commit-path side effects (a
// blur, a screen switch, or adding a member and keeping focus) — see
// onSelect/onEscape below — so this hook takes both as reactive
// reads/callbacks rather than owning them itself.
export function createQuickJumpDropdown(options: {
	rows: () => PokedexTableRow[];
	query: () => string;
	inputRef: () => HTMLInputElement | undefined;
	// The screen this search box sits on. Mod+Shift+L focuses only the
	// showing screen's box (LeafCommandRegistry), not FilterBar's under the
	// hidden table too.
	screen: "table" | "detail" | "team";
	// Caller-specific extra for a committed selection — e.g. QuickSearch
	// blurs (so the editable-target rule doesn't block the "["/"]" leaf
	// hotkey right after navigating, since it stays mounted on the same
	// screen); FilterBar's onQuickSelect switches to the detail screen, so
	// its own callback doesn't need to blur at all.
	onSelect: (id: number) => void;
	// Caller-specific extra on Escape — e.g. QuickSearch clears its
	// ephemeral query; FilterBar's dropdown dismisses without touching
	// filters.search, the table's real live filter.
	onEscape: () => void;
	// The Type suggestion (CONTEXT.md): a caller with a Type filter passes it
	// here, and the dropdown offers "dark" as that filter's chip, when the
	// filter offers it. Only FilterBar has one; QuickSearch leaves it out and
	// never sees a type entry.
	typeFilter?: {
		filter: () => TypeFilterState;
		onPick: (type: string) => void;
	};
}) {
	let open = $state(false);
	let activeIndex = $state(0);

	const items = $derived.by(() =>
		quickJumpItems(options.rows(), options.query(), options.typeFilter?.filter() ?? null));

	$effect(() => {
		void items;
		activeIndex = 0;
	});

	function onFocus() {
		open = true;
	}

	function onInput() {
		open = true;
	}

	function onBlur() {
		open = false;
	}

	// Shared by the Enter-key path (onKeydown) and the dropdown's own
	// mousedown-select — both are "commit to this id" and must go through
	// the same open/activeIndex bookkeeping plus the caller's onSelect.
	function select(item: QuickJumpItem) {
		open = false;
		if (item.kind === "pokemon") options.onSelect(item.row.id);
		else options.typeFilter?.onPick(item.type);
	}

	function onKeydown(e: KeyboardEvent) {
		const result = stepQuickJumpNav(e.key, activeIndex, items.length);
		if (result.action === "move") {
			e.preventDefault();
			activeIndex = result.index;
		} else if (result.action === "select") {
			select(items[result.index]);
		} else if (e.key === "Escape") {
			open = false;
			// Both callers blur here unconditionally — unlike the Select path,
			// this part isn't caller-specific, only the text-clearing (via
			// onEscape below) diverges.
			(e.currentTarget as HTMLInputElement).blur();
			options.onEscape();
		}
	}

	// Read during the calling component's init, as getContext requires.
	const commands = getContext<LeafCommandRegistry>(LEAF_COMMANDS_CONTEXT);
	onMount(() => commands.register(options.screen, "focusSearch", () => {
		const el = options.inputRef();
		if (!el) return false;
		el.focus();
		el.select();
		return true;
	}));

	return {
		get open() {
			return open;
		},
		get activeIndex() {
			return activeIndex;
		},
		set activeIndex(value: number) {
			activeIndex = value;
		},
		get items() {
			return items;
		},
		onFocus,
		onInput,
		onBlur,
		onKeydown,
		select,
	};
}
