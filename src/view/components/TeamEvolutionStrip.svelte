<script lang="ts">
	import { shownBranchCount, type EvolutionStrip, type StripStage } from "../../utils/evolutionStrip";
	import { watchSize } from "../viewportWatch";

	// A Team member's evolution line on its card (utils/evolutionStrip.ts): its
	// pre-evolutions, itself (ringed), the stages after it up to a branch, then
	// as many of the line's other branches as the card has room for, and "+N"
	// for the rest. A tap on a stage swaps the member for it; "+N" opens the
	// rest as a menu.
	let { strip, titleOf, onPick, onMore }: {
		strip: EvolutionStrip;
		// A stage's name as its tooltip says it ("Leafeon · not in Gen 3").
		titleOf: (stage: StripStage) => string;
		onPick: (stage: StripStage) => void;
		onMore: (anchor: HTMLElement, stages: readonly StripStage[]) => void;
	} = $props();

	// A stage: its 26px sprite, 1px border a side and the strip's 1px gap.
	// "+N": 6px padding a side around two characters, and its gap. Kept in step
	// with the rules below by hand: a stage that grew would only be clipped.
	const STAGE_WIDTH = 29;
	const MORE_WIDTH = 30;
	let fitEl = $state<HTMLElement>();
	let width = $state(0);
	$effect(() => {
		const el = fitEl;
		if (!el) return;
		return watchSize(el, () => el.clientWidth, (w) => (width = w));
	});
	// Before the first measure, none: the line first draws as it always did.
	const shown = $derived(width === 0 ? 0 : shownBranchCount(width, STAGE_WIDTH, MORE_WIDTH, strip.stages.length, strip.branches.length));
	const stages = $derived([...strip.stages, ...strip.branches.slice(0, shown)]);
	const rest = $derived(strip.branches.slice(shown));
</script>

<!-- The card's full width, so its own size is the room the strip has. -->
<div class="evo-fit" bind:this={fitEl}>
	<div class="evo-strip" role="group" aria-label="Evolutions">
		{#each stages as stage (stage.id)}
			<button
				type="button"
				class="evo-stage"
				class:current={stage.current}
				class:later={stage.laterGeneration}
				aria-current={stage.current ? "true" : undefined}
				aria-label={titleOf(stage)}
				disabled={stage.current || stage.pokemonName === null}
				onclick={() => onPick(stage)}
			>
				{#if stage.sprite}
					<img src={stage.sprite} alt="" class="evo-sprite" />
				{:else}
					<span class="evo-sprite empty">{stage.name.slice(0, 2)}</span>
				{/if}
			</button>
		{/each}
		{#if rest.length > 0}
			<button
				type="button"
				class="evo-more"
				aria-label={`${rest.length} more evolutions`}
				onclick={(e) => onMore(e.currentTarget, rest)}
			>+{rest.length}</button>
		{/if}
	</div>
</div>

<style>
	.evo-fit {
		align-self: stretch;
		margin-top: auto;
		margin-left: -3px;
		min-width: 0;
	}
	.evo-strip {
		display: flex;
		align-items: center;
		gap: 1px;
		overflow: hidden;
	}
	/* button.evo-stage: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). */
	button.evo-stage,
	button.evo-more {
		height: auto;
		min-height: 0;
		padding: 0;
		border: 1px solid transparent;
		border-radius: var(--lk-radius-s);
		background: transparent;
		box-shadow: none;
		color: var(--lk-text);
		cursor: pointer;
	}
	button.evo-stage:hover:not(:disabled),
	button.evo-more:hover {
		background: var(--lk-surface-hover);
	}
	button.evo-stage.current {
		background: color-mix(in srgb, var(--lk-text) 12%, transparent);
		cursor: default;
	}
	button.evo-stage.later {
		border: 1px dashed var(--lk-border-strong);
		opacity: 0.55;
	}
	button.evo-stage:disabled:not(.current) {
		opacity: 0.4;
		cursor: default;
	}
	.evo-sprite {
		display: block;
		width: 26px;
		height: 26px;
		image-rendering: pixelated;
	}
	.evo-sprite.empty {
		font-size: 0.7em;
		line-height: 26px;
		text-align: center;
		text-transform: capitalize;
		color: var(--lk-text-muted);
	}
	button.evo-more {
		padding: 0 6px;
		color: var(--lk-text-muted);
		font-size: 0.8em;
		line-height: 24px;
	}
</style>
