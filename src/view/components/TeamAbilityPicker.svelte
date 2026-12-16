<script lang="ts">
	import { abilityName } from "../../data/abilityNames";
	import type { AbilityEntry } from "../../data/types";
	import { formatItemName } from "../../utils/pokemonDisplay";
	import { createInfoDescription } from "../infoDescription.svelte";
	import Icon from "./Icon.svelte";
	import InfoPopoverBox from "./InfoPopoverBox.svelte";

	// A Team member's ability picker (CONTEXT.md "Team member"): the species'
	// abilities at the team's generation (TeamMemberState.abilityOptions), the
	// hidden one marked, each with an Info popover on its "i". Opens inside the
	// member's card, under its chip; the Team screen writes the pick and closes
	// it.
	let { memberLabel, generation, options, current, getDescription, onPick, onRemove, onClose }: {
		memberLabel: string;
		generation: number;
		options: readonly AbilityEntry[];
		// The ability written in the note, by its matched PokeAPI name
		// (MemberAbility.key), or null: offered as Remove, and its option (if
		// any) shown as chosen.
		current: string | null;
		// Asked for an option's name only, never `current`: a written ability the
		// table doesn't know must make no request (#69).
		getDescription: (name: string) => Promise<string | null>;
		onPick: (ability: string) => void;
		onRemove: () => void;
		onClose: () => void;
	} = $props();
	// Names the group by text, not aria-label (Obsidian would draw that as a
	// tooltip over the Info popovers inside).
	const uid = $props.id();

	const popover = createInfoDescription((name) => getDescription(name));

	// An option's English name ("Thick Fat"), as the member's chip shows it.
	const optionText = (name: string) => abilityName(name)?.label ?? formatItemName(name);
</script>

<div class="ability-picker" role="group" aria-labelledby={`${uid}-label`}>
	<span class="visually-hidden" id={`${uid}-label`}>{memberLabel}'s ability</span>
	{#if options.length === 0}
		<p class="ability-empty">{memberLabel}'s abilities in Gen {generation} show once it loads.</p>
	{:else}
		<ul class="ability-options">
			{#each options as option (`${option.isHidden}:${option.name}`)}
				<li class="ability-option">
					<button
						type="button"
						class="ability-pick"
						class:current={option.name === current}
						aria-pressed={option.name === current}
						onclick={() => onPick(option.name)}
					>
						<span class="ability-name">{optionText(option.name)}</span>
						{#if option.isHidden}<span class="hidden-tag">Hidden</span>{/if}
					</button>
					<span class="pkdx-info-target ability-info" {...popover.target(option.name)}
						><Icon name="info" size={14} strokeWidth={2} /><span class="visually-hidden">About {optionText(option.name)}</span></span
					>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="ability-actions">
		{#if current !== null}
			<button type="button" class="lk-button" onclick={onRemove}>Remove ability</button>
		{/if}
		<button type="button" class="lk-button" onclick={onClose}>Cancel</button>
	</div>
</div>

<InfoPopoverBox popover={popover}>
	{popover.body}
</InfoPopoverBox>

<style>
	.ability-picker {
		display: flex;
		flex-direction: column;
		gap: var(--lk-space-2);
		width: 100%;
		padding: var(--lk-space-2);
		border: 1px solid var(--lk-border-strong);
		border-radius: var(--lk-radius-m);
	}
	.ability-options {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.ability-option {
		display: flex;
		align-items: center;
		gap: var(--lk-space-1);
	}
	/* button.ability-pick: Obsidian's button rules otherwise win the rest
	state (root CLAUDE.md, Styles). */
	button.ability-pick {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		height: auto;
		min-height: 0;
		padding: var(--lk-space-1) var(--lk-space-2);
		border: 1px solid transparent;
		border-radius: var(--lk-radius-s);
		background: transparent;
		box-shadow: none;
		color: var(--lk-text);
		text-align: left;
		cursor: pointer;
	}
	button.ability-pick:hover {
		background: var(--lk-surface-hover);
	}
	button.ability-pick.current {
		border-color: var(--lk-accent);
	}
	/* Under the name, so a narrow card's option keeps its "i" in view. */
	.hidden-tag {
		font-size: 0.66rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--lk-text-muted);
	}
	/* The "i" is an icon, not text: no dotted underline. */
	.ability-info {
		display: inline-flex;
		padding: var(--lk-space-1);
		color: var(--lk-text-muted);
		text-decoration: none;
	}
	.ability-empty {
		margin: 0;
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
	.ability-actions .lk-button {
		height: auto;
		padding: 4px 10px;
		font-size: 0.8em;
	}
	.ability-actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--lk-space-2);
	}
	/* The info icon's name for a screen reader. Not aria-label, here or on
	any box around it: Obsidian draws the nearest aria-label as a hover
	tooltip, a second box over the Info popover (so the picker is named by
	its heading, aria-labelledby). */
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
