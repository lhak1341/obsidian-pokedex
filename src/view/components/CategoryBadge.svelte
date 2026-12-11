<script lang="ts">
	import type { ComponentProps } from "svelte";
	import { CATEGORY_COLORS, CATEGORY_ICONS } from "../../data/constants";
	import type { MoveCategory } from "../../data/types";
	import Badge from "./Badge.svelte";

	let { category, ...look }: { category: MoveCategory } & Omit<ComponentProps<typeof Badge>, "name" | "color" | "icon"> = $props();
</script>

<Badge name={category} color={CATEGORY_COLORS[category]} icon={CATEGORY_ICONS[category]} {...look} />
