<script lang="ts">
	import type { ComponentProps } from "svelte";
	import { TYPE_COLORS, TYPE_ICONS } from "../../data/constants";
	import Badge from "./Badge.svelte";

	let { type, ...look }: { type: string } & Omit<ComponentProps<typeof Badge>, "name" | "color" | "icon"> = $props();
</script>

<Badge name={type} color={TYPE_COLORS[type] ?? "var(--lk-text-faint)"} icon={TYPE_ICONS[type] ?? "circle"} {...look} />
