<script lang="ts">
	import { CATEGORY_COLORS } from "../../data/constants";
	import type { PokedexTableRow } from "../../data/types";
	import { pokemonNameText } from "../../utils/pokemonDisplay";
	import { statBarFraction } from "../../utils/stats";
	import { formatMultiplier, type TeamAnalysis, type TeamMemberState } from "../../utils/teamAnalysis";
	import { attackSplit, coverageNotes, hardToHit, safeSwitchIns, speedAndBulk, type Suggestion, suggestChanges, suggestionPool, teamRoles } from "../../utils/teamInsights";
	import type { TeamTab } from "../../utils/teamTabs";
	import { createInfoPopover } from "../infoPopover.svelte";
	import InfoPopoverBox from "./InfoPopoverBox.svelte";
	import TypeBadge from "./TypeBadge.svelte";

	// One tab of an open Team's analysis (CONTEXT.md "Team analysis"). What each
	// panel says is worked out in utils/teamAnalysis.ts and teamInsights.ts; a
	// $derived runs only while something reads it, so the two that scan every
	// row cost nothing until their tab shows.
	let { tab, members, result, generation, rows, loading, places, phone, useTypeIcons, labelOf, suggestFrom, onSuggestFrom, onApply }: {
		tab: Exclude<TeamTab, "team">;
		// By slot: every member, uncounted ones too.
		members: readonly TeamMemberState[];
		result: TeamAnalysis;
		generation: number;
		// The loaded browse rows, unscoped.
		rows: readonly PokedexTableRow[];
		// Rows are still streaming in.
		loading: boolean;
		// How many a team holds.
		places: number;
		phone: boolean;
		useTypeIcons: boolean;
		// A member's name as text.
		labelOf: (member: TeamMemberState) => string;
		// The generations picked to suggest from, [] for any: the Team screen's,
		// since a phone's tab switch remounts this.
		suggestFrom: readonly number[];
		onSuggestFrom: (generations: number[]) => void;
		// Writes a suggestion to the note, resolving whether it was written.
		onApply: (suggestion: Suggestion) => Promise<boolean>;
	} = $props();

	const uid = $props.id();

	const switchIns = $derived(safeSwitchIns(members, result.defence));
	const split = $derived(attackSplit(members, generation));
	const roles = $derived(teamRoles(members, generation));
	const pace = $derived(speedAndBulk(members, generation));
	const hard = $derived(hardToHit(members, rows, generation));
	// A move still loading would read as a gap.
	const movesLoading = $derived(members.some((m) => m.moves.some((move) => move.status === "loading")));
	const pool = $derived(suggestionPool(rows, generation, suggestFrom));
	const suggestions = $derived(movesLoading ? [] : suggestChanges(members, result.defence, pool.rows, generation, places));

	const HARD_SHOWN = 8;
	// A STAB 120-power move fills the coverage bar.
	const FULL_STRENGTH = 180;

	const nameAt = (slot: number) => (members[slot] ? labelOf(members[slot]) : "");
	const statName = { physical: "Attack", special: "Special Attack" };
	const otherStat = { physical: "Special Attack", special: "Attack" };

	// The suggestion being written: its buttons wait for the note's re-read,
	// which brings new suggestions, so a second tap never adds it twice.
	let applied = $state.raw<Suggestion | null>(null);
	const applying = $derived(applied !== null && suggestions.includes(applied));
	async function apply(suggestion: Suggestion) {
		// Two taps in one frame: the button isn't drawn disabled yet.
		if (applying) return;
		applied = suggestion;
		if (!(await onApply(suggestion))) applied = null;
	}
	// Not while one is being written: new suggestions would end `applying`
	// before the note's re-read does.
	function toggleFrom(id: number) {
		if (applying) return;
		onSuggestFrom(suggestFrom.includes(id) ? suggestFrom.filter((g) => g !== id) : [...suggestFrom, id]);
	}

	// What each role is, on its name.
	const rolePopover = createInfoPopover();
	const openRole = $derived(roles.rows.find((role) => role.label === rolePopover.open));
</script>

{#snippet sprite(slot: number)}
	{@const member = members[slot]}
	{#if member?.row?.spriteDataUri}
		<img src={member.row.spriteDataUri} alt={labelOf(member)} title={labelOf(member)} class="table-sprite" />
	{:else if member}
		<span class="table-sprite empty" title={labelOf(member)}>{member.name.slice(0, 2)}</span>
	{/if}
{/snippet}

{#snippet rowSprite(row: PokedexTableRow)}
	{#if row.spriteDataUri}
		<img src={row.spriteDataUri} alt="" class="table-sprite" />
	{:else}
		<span class="table-sprite empty" aria-hidden="true">{row.name.slice(0, 2)}</span>
	{/if}
{/snippet}

{#snippet bar(fraction: number)}
	<span class="bar" aria-hidden="true"><span class="bar-fill" style:width={`${Math.round(Math.min(fraction, 1) * 100)}%`}></span></span>
{/snippet}

<!-- The defence table keeps one column per member plus W/R/I, so it must fit a
phone leaf without scrolling sideways (#51): 3-letter type badges and small
sprites. -->
{#snippet defencePanel()}
	<section class="panel defence-panel">
		<h3 class="section-heading">Defence</h3>
		<table class="matchups defence">
			<thead>
				<tr>
					<th scope="col"><span class="visually-hidden">Attacking type</span></th>
					{#each members as member (member.slot)}
						<th scope="col" class="member-col" class:uncounted={member.uncounted !== null}>{@render sprite(member.slot)}</th>
					{/each}
					<th scope="col" class="count-col weak-count" title="Weak">W</th>
					<th scope="col" class="count-col" title="Resist">R</th>
					<th scope="col" class="count-col" title="Immune">I</th>
				</tr>
			</thead>
			<tbody>
				{#each result.defence as row (row.type)}
					<tr class:shared={row.sharedWeakness} class:unresisted={row.unresisted}>
						<th scope="row" title={row.type}><TypeBadge type={row.type} useIcon={useTypeIcons} compact abbreviated /></th>
						{#each row.multipliers as value, slot (slot)}
							<td
								class="mult"
								class:weak={value !== null && value > 1}
								class:very-weak={value !== null && value >= 4}
								class:resist={value !== null && value < 1}
								class:uncounted={(members[slot]?.uncounted ?? null) !== null}
							>{formatMultiplier(value, true)}</td>
						{/each}
						<td class="count weak-count">{row.weak || ""}</td>
						<td class="count resist-count">{row.resist || ""}</td>
						<td class="count">{row.immune || ""}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="legend">
			<span class="legend-mark shared"></span>Shared weakness
			<span class="legend-mark unresisted"></span>Unresisted
		</p>
	</section>
{/snippet}

{#snippet switchInPanel()}
	<section class="panel side-panel">
		<h3 class="section-heading">Safe switch-ins</h3>
		{#if switchIns.note}<p class="note">{switchIns.note}</p>{/if}
		<p class="explain">What each member is weak to, and who can come in on it.</p>
		<ul class="switch-ins">
			{#each switchIns.rows as row (row.slot)}
				<li class="switch-row">
					{@render sprite(row.slot)}
					<div class="switch-types">
						{#each row.weaknesses as weakness (weakness.type)}
							<span class="switch-type" class:stuck={weakness.teammates.length === 0}>
								<TypeBadge type={weakness.type} useIcon={useTypeIcons} compact abbreviated />
								{#if weakness.multiplier >= 4}<span class="times">{formatMultiplier(weakness.multiplier, false)}</span>{/if}
								{#each weakness.teammates as slot (slot)}{@render sprite(slot)}{:else}<span class="nobody">no one</span>{/each}
							</span>
						{:else}
							<span class="muted">No weakness</span>
						{/each}
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}

<!-- Damaging moves where a member has moves, its own types (STAB) where not. -->
{#snippet coveragePanel()}
	<section class="panel coverage-panel">
		<h3 class="section-heading">Coverage</h3>
		{#each coverageNotes(result.coverage) as line (line)}<p class="note">{line}</p>{/each}
		<table class="matchups coverage">
			<thead>
				<tr>
					<th scope="col"><span class="visually-hidden">Defending type</span></th>
					<th scope="col">Best</th>
					<th scope="col" class="text-col">Strongest</th>
					<th scope="col" class="text-col" title="Power × accuracy, and 1.5 for a move of the user's own type">Power</th>
					<th scope="col" class="text-col">Backup</th>
				</tr>
			</thead>
			<tbody>
				{#each result.coverage as row (row.type)}
					{@const [top, ...backup] = row.hits}
					<tr class:no-hit={row.noSuperEffective && !row.walled} class:walled={row.walled}>
						<th scope="row" title={row.type}><TypeBadge type={row.type} useIcon={useTypeIcons} compact abbreviated /></th>
						<td class="mult" class:weak={row.best > 1}>{formatMultiplier(row.best, false)}</td>
						<td class="strongest">
							{#if top}
								<span class="strongest-line" title={`${nameAt(top.slot)}: ${top.move ?? "no moves set, its own type"}`}>
									{@render sprite(top.slot)}<span class="move-name" class:muted={top.move === null}>{top.move ?? "own type"}</span>
								</span>
							{/if}
						</td>
						<td class="power" class:low={row.onlyWeak}>
							{#if top && top.strength !== null}
								<span class="power-line">{@render bar(top.strength / FULL_STRENGTH)}<span class="number">{top.strength}</span></span>
							{/if}
						</td>
						<td class="backup">
							{#if row.oneHitter}
								<span class="nobody">none</span>
							{:else if phone}
								{#if backup.length > 0}<span title={backup.map((h) => nameAt(h.slot)).join(", ")}>+{backup.length}</span>{/if}
							{:else}
								{#each backup as hit (hit.slot)}{@render sprite(hit.slot)}{/each}
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="legend">
			<span class="legend-mark no-hit"></span>No super-effective hit
			<span class="legend-mark walled"></span>Walled
		</p>
	</section>
{/snippet}

{#snippet splitPanel()}
	{@const total = split.physical + split.special}
	<section class="panel">
		<h3 class="section-heading">Attack split</h3>
		{#if total === 0}
			<p class="explain">No damaging moves set yet.</p>
		{:else}
			{#if split.note}<p class="note">{split.note}</p>{/if}
			<div class="split-bar" aria-hidden="true">
				<span style:flex-grow={split.physical} style:background={CATEGORY_COLORS.physical}></span>
				<span style:flex-grow={split.special} style:background={CATEGORY_COLORS.special}></span>
			</div>
			<p class="split-key"><span>{split.physical} physical</span><span>{split.special} special</span></p>
			{#if split.mismatches.length > 0}
				<ul class="lines">
					{#each split.mismatches as miss (`${miss.slot}:${miss.move}`)}
						<li>{nameAt(miss.slot)}'s {miss.move} uses its {statName[miss.category]} ({miss.uses}), below its {otherStat[miss.category]} ({miss.other})</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</section>
{/snippet}

{#snippet hardPanel()}
	<section class="panel">
		<h3 class="section-heading">Hard to hit</h3>
		{#if hard}
			<p class="explain">
				{hard.rows.length === 0 ? "Every" : `${hard.rows.length} of ${hard.checked}`} fully evolved Pokémon loaded for Gen {generation}
				{hard.rows.length === 0 ? "takes" : "take"} {hard.rows.length === 0 ? "a" : "no"} super-effective hit from this team{loading ? ", so far" : ""}.
			</p>
			{#if hard.rows.length > 0}<ul class="pokemon-list">
				{#each hard.rows.slice(0, HARD_SHOWN) as entry (entry.row.id)}
					<li class="pokemon-line">
						{@render rowSprite(entry.row)}
						<span class="pokemon-name">{pokemonNameText(entry.row)}</span>
						<span class="types">{#each entry.types as type (type)}<TypeBadge {type} useIcon={useTypeIcons} compact abbreviated />{/each}</span>
						<span class="best">{formatMultiplier(entry.best, false)}</span>
					</li>
				{/each}
			</ul>{/if}
			{#if hard.rows.length > HARD_SHOWN}<p class="explain">And {hard.rows.length - HARD_SHOWN} more.</p>{/if}
			{#if hard.noWeakness.length > 0}
				<p class="explain">No type is super effective on {hard.noWeakness.map(pokemonNameText).join(", ")}.</p>
			{/if}
		{:else}
			<p class="explain">Nothing on this team attacks yet.</p>
		{/if}
	</section>
{/snippet}

{#snippet rolesPanel()}
	<section class="panel side-panel">
		<h3 class="section-heading">Roles</h3>
		{#if roles.note}<p class="note">{roles.note}</p>{/if}
		<dl class="roles">
			{#each roles.rows as role (role.key)}
				<dt><span class="pkdx-info-target" {...rolePopover.target(role.label)}>{role.label}</span></dt>
				<dd>
					{#each role.by as entry (entry.slot)}
						<span class="role-entry">{@render sprite(entry.slot)}{entry.moves.join(", ")}</span>
					{:else}
						<span class="muted">No one</span>
					{/each}
				</dd>
			{/each}
		</dl>
		{#if roles.withoutMoves.length > 0}
			<p class="explain">No moves set: {roles.withoutMoves.map(nameAt).join(", ")}.</p>
		{/if}
	</section>
{/snippet}

{#snippet statsPanel()}
	<section class="panel side-panel">
		<h3 class="section-heading">Base Speed</h3>
		{#if pace.rows.length > 0}
			<p class="explain">{pace.slow} of {pace.rows.length} under {pace.slowBelow}.</p>
		{/if}
		<ul class="stat-rows">
			{#each pace.rows as row (row.slot)}
				<li class="stat-row">{@render sprite(row.slot)}<span class="stat-name">{nameAt(row.slot)}</span>{@render bar(statBarFraction(row.speed))}<span class="number">{row.speed}</span></li>
			{/each}
		</ul>
		<h3 class="section-heading second">Base bulk</h3>
		<p class="explain">HP with Defense (physical) and with Special Defense (special), on a base stat's scale.{generation === 1 ? " Gen 1 had one Special stat, which isn't kept here, so this uses today's two." : ""}</p>
		<ul class="stat-rows">
			{#each pace.rows as row (row.slot)}
				<li class="stat-row">
					{@render sprite(row.slot)}<span class="stat-name">{nameAt(row.slot)}</span>
					<span class="bulk">
						<span class="bulk-line"><span class="bulk-label">Physical</span>{@render bar(statBarFraction(row.physicalBulk))}<span class="number">{row.physicalBulk}</span></span>
						<span class="bulk-line"><span class="bulk-label">Special</span>{@render bar(statBarFraction(row.specialBulk))}<span class="number">{row.specialBulk}</span></span>
					</span>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}

{#snippet suggestionsPanel()}
	<section class="panel">
		<h3 class="section-heading">Suggestions</h3>
		{#if pool.generations.length > 1}
			<div class="suggest-from" role="group" aria-labelledby={`${uid}-from`}>
				<span class="suggest-from-label" id={`${uid}-from`}>From</span>
				{#each pool.generations as id (id)}
					<button
						type="button"
						class="lk-chip lk-chip--toggle filter-chip"
						aria-pressed={suggestFrom.includes(id)}
						disabled={applying}
						onclick={() => toggleFrom(id)}
					>Gen {id}</button>
				{/each}
			</div>
		{/if}
		{#if movesLoading}
			<p class="explain">Loading moves...</p>
		{:else if suggestions.length === 0}
			<p class="explain">No Pokémon loaded{pool.narrowed ? " from the picked generations" : ""} would clearly close more gaps than it opens{loading ? ", so far" : ""}.</p>
		{:else}
			<ul class="suggestions">
				{#each suggestions as suggestion (suggestion.row.id)}
					<li class="suggestion" aria-labelledby={`${uid}-${suggestion.row.id}`}>
						<div class="pokemon-line">
							{@render rowSprite(suggestion.row)}
							<span class="pokemon-name" id={`${uid}-${suggestion.row.id}`}>{pokemonNameText(suggestion.row)}</span>
							<span class="types">{#each suggestion.types as type (type)}<TypeBadge {type} useIcon={useTypeIcons} compact abbreviated />{/each}</span>
						</div>
						{#if suggestion.replaces !== null}<p class="explain">In place of {nameAt(suggestion.replaces)}</p>{/if}
						<dl class="changes">
							<dt>Fixes</dt>
							<dd>{#each suggestion.fixes as line (line)}<span>{line}</span>{/each}</dd>
							{#if suggestion.adds.length > 0}
								<dt>Adds</dt>
								<dd>{#each suggestion.adds as line (line)}<span>{line}</span>{/each}</dd>
							{/if}
							{#if suggestion.loses.length > 0}
								<dt>Loses</dt>
								<dd><span>{suggestion.loses.join(", ")}</span></dd>
							{/if}
						</dl>
						<button type="button" class="lk-button" disabled={applying} onclick={() => apply(suggestion)}>
							{suggestion.replaces === null ? "Add to team" : "Swap in"}
						</button>
					</li>
				{/each}
			</ul>
			<p class="explain">
				Judged by its own types, since it has no moves yet. Not checked: whether your game has it.
				{suggestions.some((s) => s.replaces !== null) ? "A swap leaves the old member's moves, ability and item behind." : ""}
			</p>
		{/if}
	</section>
{/snippet}

<div class="matchup-panels" class:phone>
	{#if tab === "defence"}
		{@render defencePanel()}
		{#if switchIns.rows.length > 0}{@render switchInPanel()}{/if}
	{:else if tab === "offence"}
		{#if result.coverage.length > 0}{@render coveragePanel()}{/if}
		<div class="panel-stack">
			{@render splitPanel()}
			{@render hardPanel()}
		</div>
	{:else if tab === "balance"}
		{@render rolesPanel()}
		{@render statsPanel()}
	{:else}
		{@render suggestionsPanel()}
	{/if}
</div>
{#if tab === "defence" || tab === "offence"}<p class="footnote">{result.footnote}</p>{/if}

<InfoPopoverBox popover={rolePopover}>{openRole?.description}</InfoPopoverBox>

<style>
	/* Two panels side by side, the first wider. They stack where both no longer
	fit. */
	.matchup-panels {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--lk-space-2);
		width: 100%;
	}
	.defence-panel {
		flex: 3 1 300px;
	}
	.coverage-panel {
		flex: 3 1 340px;
	}
	.side-panel {
		flex: 2 1 260px;
	}
	.panel-stack {
		display: flex;
		flex: 2 1 260px;
		flex-direction: column;
		gap: var(--lk-space-2);
		min-width: 0;
	}
	.matchup-panels > .panel:only-child {
		flex: 1 1 100%;
	}
	/* The detail screen's panel. */
	.panel {
		min-width: 0;
		border: 1px solid var(--lk-border);
		border-radius: var(--lk-radius-m);
		background: var(--lk-surface-chrome);
		padding: 14px 16px;
	}
	/* The phone's Defence table with seven members needs all but ~20px of a
	366px leaf. */
	.phone .panel {
		padding: 12px 8px;
	}
	/* The detail screen's section heading, in the accent: a team has no one
	type colour. */
	.section-heading {
		margin: 0 0 10px;
		padding-left: 9px;
		border-left: 3px solid var(--lk-accent);
		font-family: var(--lk-font-code);
		font-size: 0.7rem;
		font-weight: 600;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: var(--lk-text-muted);
		line-height: 1.3;
	}
	/* Separate borders: each tinted multiplier is a cell of its own. */
	table.matchups {
		width: 100%;
		margin: 0;
		border-collapse: separate;
		border-spacing: 2px;
		font-size: 0.85em;
		font-variant-numeric: tabular-nums;
	}
	/* A column per member, no wider for a small team, narrower on a phone: auto
	layout shrinks these widths to fit the panel. */
	table.defence {
		width: auto;
		max-width: 100%;
	}
	table.defence .member-col {
		width: 46px;
		min-width: 0;
	}
	table.matchups th,
	table.matchups td {
		height: 24px;
		padding: 0;
		border: none;
		background: transparent;
		text-align: center;
		line-height: 1;
	}
	table.matchups th:first-child {
		width: 46px;
		text-align: left;
	}
	table.matchups .count-col,
	table.matchups .count {
		width: 22px;
		color: var(--lk-text-muted);
		font-weight: 400;
	}
	.phone table.matchups .count-col {
		width: 18px;
	}
	/* No taller than a table row. */
	.table-sprite {
		display: inline-block;
		width: 24px;
		height: 24px;
		image-rendering: pixelated;
		vertical-align: middle;
	}
	.table-sprite.empty {
		font-size: 0.75em;
		line-height: 24px;
		color: var(--lk-text-muted);
	}
	table.matchups td {
		border-radius: var(--lk-radius-s);
	}
	table.matchups .mult.weak {
		background: var(--lk-danger-soft);
		font-weight: 600;
	}
	table.matchups .mult.very-weak {
		background: color-mix(in srgb, var(--lk-danger) 45%, transparent);
	}
	table.matchups .mult.resist {
		background: var(--lk-success-soft);
	}
	/* On offence a big multiplier is the good news. */
	table.coverage .mult.weak {
		background: var(--lk-success-soft);
	}
	table.coverage td.mult {
		width: 44px;
	}
	table.coverage .text-col,
	table.coverage .strongest,
	table.coverage .power,
	table.coverage .backup {
		padding-left: var(--lk-space-2);
		text-align: left;
	}
	/* All the width left over, and no more: a long move name is cut, not let
	push the table past a phone. */
	table.coverage .strongest {
		width: 100%;
		max-width: 0;
	}
	.strongest-line,
	.power-line {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.move-name {
		min-width: 0;
		overflow: hidden;
		line-height: 1.3;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.power-line .bar {
		flex: none;
		width: 56px;
	}
	.phone .power-line .bar {
		width: 28px;
	}
	table.coverage .backup {
		white-space: nowrap;
	}
	/* Obsidian's img max-width lets a table column shrink to nothing under its
	sprites. The defence table relies on that to fit a phone; this one must not. */
	.backup .table-sprite {
		max-width: none;
	}
	.power.low .bar-fill {
		background: var(--lk-warning);
	}
	.bar {
		flex: 1;
		height: 6px;
		overflow: hidden;
		border-radius: var(--lk-radius-pill);
		background: color-mix(in srgb, var(--lk-text) 10%, transparent);
	}
	.bar-fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--lk-accent);
	}
	.number {
		flex: none;
		min-width: 2.2em;
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
	.muted {
		color: var(--lk-text-muted);
	}
	.nobody {
		padding: 1px 5px;
		border-radius: var(--lk-radius-s);
		background: var(--lk-warning-soft);
		box-shadow: inset 0 0 0 1px var(--lk-warning);
		font-size: 0.85em;
	}
	.note {
		margin: 0 0 6px;
		font-size: 0.9em;
		font-weight: 600;
	}
	.explain {
		margin: 0 0 8px;
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
	.switch-ins,
	.lines,
	.pokemon-list,
	.stat-rows,
	.suggestions {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 0.85em;
	}
	.switch-row,
	.stat-row,
	.pokemon-line {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.switch-row {
		align-items: flex-start;
	}
	.switch-row + .switch-row {
		padding-top: 6px;
		border-top: 1px solid var(--lk-border);
	}
	.switch-types {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		gap: 4px 12px;
		min-height: 24px;
		align-items: center;
	}
	.switch-type {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.times {
		color: var(--lk-danger);
		font-weight: 600;
	}
	.split-bar {
		display: flex;
		gap: 2px;
		height: 10px;
		overflow: hidden;
		border-radius: var(--lk-radius-pill);
	}
	.split-bar > span {
		flex-basis: 0;
	}
	.split-key {
		display: flex;
		justify-content: space-between;
		margin: 4px 0 8px;
		font-size: 0.85em;
	}
	.pokemon-name {
		flex: 1;
		min-width: 0;
		font-weight: 600;
	}
	.types {
		display: inline-flex;
		gap: 4px;
	}
	.best {
		min-width: 2em;
		color: var(--lk-text-muted);
		text-align: right;
	}
	.pokemon-list + .explain,
	.suggestions + .explain,
	.roles + .explain {
		margin-top: 8px;
	}
	.roles,
	.changes {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 6px var(--lk-space-3);
		margin: 0;
		font-size: 0.85em;
	}
	.roles dt,
	.changes dt {
		color: var(--lk-text-muted);
	}
	.roles dd,
	.changes dd {
		margin: 0;
	}
	.roles dt,
	.roles dd {
		min-height: 24px;
		line-height: 24px;
	}
	.roles dd {
		display: flex;
		flex-wrap: wrap;
		gap: 0 12px;
	}
	.role-entry {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.changes dd > span {
		display: block;
	}
	.section-heading.second {
		margin-top: 16px;
	}
	.stat-name {
		flex: none;
		width: 7.5em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.bulk {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}
	.bulk-line {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.bulk-label {
		width: 4.2em;
		color: var(--lk-text-muted);
	}
	.suggest-from {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		margin-bottom: 10px;
	}
	.suggest-from-label {
		margin-right: 4px;
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
	.suggestions {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: var(--lk-space-2);
	}
	.suggestion {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: flex-start;
		padding: 10px;
		border: 1px solid var(--lk-border);
		border-radius: var(--lk-radius-m);
	}
	.suggestion .pokemon-line {
		width: 100%;
	}
	.suggestion .explain {
		margin: 0;
	}
	.suggestion .lk-button {
		margin-top: auto;
	}
	.matchups .uncounted {
		opacity: 0.4;
	}
	table.matchups tr.shared .weak-count,
	.legend-mark.shared {
		background: var(--lk-danger);
		color: var(--lk-surface);
		font-weight: 700;
	}
	table.matchups tr.unresisted .resist-count,
	.legend-mark.unresisted,
	table.matchups tr.no-hit .mult,
	.legend-mark.no-hit {
		background: var(--lk-warning-soft);
		box-shadow: inset 0 0 0 1px var(--lk-warning);
	}
	table.matchups tr.walled .mult,
	.legend-mark.walled {
		background: var(--lk-danger-soft);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--lk-space-1) var(--lk-space-2);
		margin: 10px 0 0;
		color: var(--lk-text-muted);
		font-size: 0.8em;
	}
	.legend-mark {
		display: inline-block;
		width: 12px;
		height: 12px;
		border-radius: var(--lk-radius-s);
	}
	.footnote {
		margin: 0;
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
