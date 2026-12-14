<script lang="ts">
	import { FLAVOR_TEXT_TABS_BY_GEN } from "../../data/constants";
	import { resolveTabsForGen, type RememberedTabs } from "../../utils/generationFallback";
	import Icon from "./Icon.svelte";

	// The remembered flavor version is DetailScreen's (see RememberedTabs):
	// this panel is unmounted on every prev/next load and every phone tab
	// switch, so it keeps no tab state of its own. It stays on e.g. "Emerald"
	// while browsing several Pokemon and across an Active Gen switch, and falls
	// back to the first tab this entry has data for (see flavorTabs) when the
	// remembered key isn't among them, so it never needs a null case.
	let { flavorTexts, activeGen, remembered, onRemember }: {
		flavorTexts: Record<string, string>;
		activeGen: number;
		remembered: RememberedTabs;
		onRemember: (patch: Partial<RememberedTabs>) => void;
	} = $props();

	// Tabs for the active generation that this species actually has flavor
	// text for (a cache written before a tab existed can be missing one
	// until the user clears the cache, see PokedexRepository.getOrFetchSpecies)
	// — falling back to the latest supported generation's tabs when the
	// active generation predates this species (e.g. viewing a Gen 4 mon with
	// Active Gen set to Gen 3, which has no data for it at all), see
	// resolveTabsForGen.
	const resolvedFlavor = $derived.by(() =>
		resolveTabsForGen(FLAVOR_TEXT_TABS_BY_GEN, activeGen, (tab) => !!flavorTexts[tab.key], remembered.flavorVersion),
	);
	const flavorTabs = $derived(resolvedFlavor.tabs);
	const activeFlavorIndex = $derived(resolvedFlavor.selectedIndex);
	const currentFlavorTab = $derived(resolvedFlavor.selected);
	const currentFlavorText = $derived(currentFlavorTab ? flavorTexts[currentFlavorTab.key] ?? null : null);

	function cycleFlavorVersion(direction: 1 | -1) {
		if (flavorTabs.length === 0) return;
		const nextIndex = (activeFlavorIndex + direction + flavorTabs.length) % flavorTabs.length;
		onRemember({ flavorVersion: flavorTabs[nextIndex].key });
	}
</script>

{#if currentFlavorText}
	<div class="flavor-block">
		<div class="flavor-version-toggle">
			<button
				type="button"
				class="flavor-version-arrow"
				onclick={() => cycleFlavorVersion(-1)}
				disabled={flavorTabs.length < 2}
				aria-label="Previous game version"
			>
				<Icon name="chevron-left" size={12} strokeWidth={2.5} />
			</button>
			<span class="flavor-version-label">{currentFlavorTab?.label}</span>
			<button
				type="button"
				class="flavor-version-arrow"
				onclick={() => cycleFlavorVersion(1)}
				disabled={flavorTabs.length < 2}
				aria-label="Next game version"
			>
				<Icon name="chevron-right" size={12} strokeWidth={2.5} />
			</button>
		</div>
		<p class="flavor-text">{currentFlavorText}</p>
	</div>
{/if}

<style>
	/* Toggle + description grouped in their own tight column so they read as
	one unit, independent of identity-col's larger 20px rhythm between major
	blocks (portrait / name / height-weight / description) in DetailScreen. */
	.flavor-block {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.flavor-text {
		margin: 0;
		padding-left: 10px;
		border-left: 2px solid var(--lk-border);
		color: var(--lk-text-muted);
		font-family: var(--lk-font-interface);
		font-size: 0.82rem;
		line-height: 1.45;
	}
	/* Spans the identity column's full width, like a carousel control —
	arrows pinned to the edges, label centered between them. Text styling
	matches StatBars' .bar-label (the HP/Atk/... stat labels) rather than
	inventing a new one, since this plays the same "small muted caption"
	role. */
	.flavor-version-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}
	.flavor-version-arrow {
		display: flex;
		align-items: center;
		justify-content: center;
		width: auto;
		height: auto;
		padding: 2px;
		background: none;
		border: none;
		color: var(--lk-text-muted);
		cursor: pointer;
		opacity: 0.7;
		transition: opacity var(--lk-duration-fast) ease-out;
	}
	.flavor-version-arrow:hover:not(:disabled) {
		opacity: 1;
	}
	.flavor-version-arrow:disabled {
		visibility: hidden;
	}
	.flavor-version-label {
		flex: 1;
		text-align: center;
		font-weight: 600;
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
</style>
