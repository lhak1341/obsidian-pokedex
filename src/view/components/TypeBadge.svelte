<script lang="ts">
	import type { ComponentProps } from "svelte";
	import { TYPE_COLORS, TYPE_ICONS } from "../../data/constants";
	import Badge from "./Badge.svelte";

	let { type, abbreviated = false, ...look }: {
		type: string;
		// The first three letters ("Gro"), for the Team screen's tables, whose
		// every member column must fit a phone. The icon badge keeps its glyph.
		abbreviated?: boolean;
	} & Omit<ComponentProps<typeof Badge>, "name" | "color" | "icon"> = $props();

	// PokeAPI's name for the ??? type, which only a move's past type has (Curse
	// before Black/White). Not in TYPE_NAMES, so no filter offers it.
	const isUnknown = $derived(type === "unknown");
</script>

<Badge
	name={isUnknown ? "???" : abbreviated && !look.useIcon ? type.slice(0, 3) : type}
	color={TYPE_COLORS[type] ?? "var(--lk-text-faint)"}
	icon={isUnknown ? "circle-help" : (TYPE_ICONS[type] ?? "circle")}
	{...look}
/>
