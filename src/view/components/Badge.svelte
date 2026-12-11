<script lang="ts">
	import Icon from "./Icon.svelte";

	// The coloured badge TypeBadge and CategoryBadge draw: a text pill, or a
	// filled circle with a white glyph and the name as its tooltip.
	let { name, color, icon, useIcon = false, selected = false, compact = false, small = false }: {
		name: string;
		color: string;
		icon: string;
		useIcon?: boolean;
		selected?: boolean;
		// ~60% scale for contexts too small for the normal badge size (e.g.
		// evolution chain cards, which need per-stage types but have nowhere
		// near a table cell's or the header's width to spend on them).
		compact?: boolean;
		// A 22px icon with a ~14px glyph: the Narrow pane table's Type column,
		// where two of them and a 3px gap fit 58px, and the narrow move table's
		// Type and Cat columns (which shrink it once more at their narrowest).
		small?: boolean;
	} = $props();

	const glyphSize = $derived(compact ? 10 : small ? 14 : 17);
</script>

{#if useIcon}
	<span class="badge-icon" class:selected class:compact class:small style:background-color={color} title={name}>
		<Icon name={icon} size={glyphSize} strokeWidth={2.25} />
	</span>
{:else}
	<span class="badge" class:selected class:compact style:background-color={color}>
		{name}
	</span>
{/if}

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		/* A tight table sets both (MoveBrowser). */
		padding: 3px var(--pkdx-badge-pad-x, 11px);
		margin-right: var(--pkdx-badge-gap, 4px);
		border-radius: 999px;
		font-size: 0.8em;
		font-weight: 600;
		color: var(--pkdx-type-text);
		text-transform: capitalize;
		text-shadow: var(--pkdx-type-text-shadow);
		opacity: 0.85;
		transition: opacity var(--lk-duration-fast) ease-out, box-shadow var(--lk-duration-fast) ease-out;
	}
	.badge.selected {
		opacity: 1;
		box-shadow: 0 0 0 2px var(--lk-accent);
	}
	.badge.compact {
		padding: 2px 7px;
		margin-right: 0;
		/* Evolution cards only. 0.5em drew 6.5px text. */
		font-size: 0.72em;
	}
	.badge-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 27px;
		height: 27px;
		margin-right: var(--pkdx-badge-gap, 4px);
		border-radius: 50%;
		color: var(--pkdx-type-text);
		opacity: 0.85;
		transition: opacity var(--lk-duration-fast) ease-out, box-shadow var(--lk-duration-fast) ease-out;
	}
	.badge-icon.selected {
		opacity: 1;
		box-shadow: 0 0 0 2px var(--lk-accent);
	}
	.badge-icon.small {
		width: var(--pkdx-badge-small, 22px);
		height: var(--pkdx-badge-small, 22px);
		margin-right: 0;
	}
	.badge-icon.compact {
		width: 16px;
		height: 16px;
		margin-right: 0;
	}
</style>
