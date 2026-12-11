<script lang="ts">
	import type { ComponentProps } from "svelte";
	import { TYPE_COLORS, TYPE_ICONS } from "../../data/constants";
	import Badge from "./Badge.svelte";

	let { type, ...look }: { type: string } & Omit<ComponentProps<typeof Badge>, "name" | "color" | "icon"> = $props();

	// PokeAPI's name for the ??? type, which only a move's past type has (Curse
	// before Black/White). Not in TYPE_NAMES, so no filter offers it.
	const isUnknown = $derived(type === "unknown");
</script>

<Badge
	name={isUnknown ? "???" : type}
	color={TYPE_COLORS[type] ?? "var(--lk-text-faint)"}
	icon={isUnknown ? "circle-help" : (TYPE_ICONS[type] ?? "circle")}
	{...look}
/>
