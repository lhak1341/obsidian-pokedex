<script lang="ts">
	import { Notice } from "obsidian";
	import { onMount, untrack } from "svelte";
	import { GENERATIONS } from "../../data/constants";
	import type { PokedexTableRow } from "../../data/types";
	import { formatPokemonDisplayName } from "../../utils/pokemonDisplay";
	import { describeTeamWarning, labelTeams, type TeamNote } from "../../utils/teamNote";
	import { indexRowsByPokemonName, teamRoster } from "../../utils/teamRoster";
	import type { TeamSource } from "../VaultTeams";
	import TypeBadge from "./TypeBadge.svelte";

	// The Team list and one open Team (CONTEXT.md). Each is a View history
	// entry (PokedexApp turns the callbacks into records). A wide pane shows the
	// list beside the open team; a phone shows them as separate screens.
	// Nothing here reads Active Gen: a team's typing is at its own generation
	// (utils/teamRoster.ts).
	let {
		teams, rows, enabledGenerations, useTypeIcons, phone, openPath, onOpenTeam, onBackToTeams, onBackToTable,
	}: {
		teams: TeamSource;
		// The loaded browse rows, unscoped: each member's row is found by its
		// PokeAPI name and scoped to the team's generation.
		rows: PokedexTableRow[];
		enabledGenerations: readonly number[];
		useTypeIcons: boolean;
		phone: boolean;
		// The team record's path, or null on the team-list record.
		openPath: string | null;
		onOpenTeam: (path: string) => void;
		onBackToTeams: () => void;
		onBackToTable: () => void;
	} = $props();

	// $state.raw: only ever reassigned, from a fresh read after a vault change.
	let teamNotes = $state.raw<TeamNote[]>(untrack(() => teams.list()));
	onMount(() => teams.subscribe(() => (teamNotes = teams.list())));

	const listed = $derived(labelTeams(teamNotes));
	const open = $derived(openPath === null ? null : (listed.find((t) => t.team.path === openPath) ?? null));
	const rowsByName = $derived(indexRowsByPokemonName(rows));
	const roster = $derived(open ? teamRoster(open.team, rowsByName) : []);

	const genLabel = (generation: number) => `Gen ${generation}`;

	// The pill offers the enabled generations, plus the team's own if it is
	// turned off, so the dropdown never shows a value it doesn't list.
	function generationChoices(current: number | null): number[] {
		return GENERATIONS.map((g) => g.id).filter((id) => enabledGenerations.includes(id) || id === current);
	}

	// The select shows the picked value at once; the note's re-read confirms
	// it. A failed write puts the select back to what the note still says.
	function writeGeneration(team: TeamNote, select: HTMLSelectElement) {
		const generation = Number(select.value);
		if (!Number.isInteger(generation) || generation === team.generation) return;
		teams.setGeneration(team.path, generation).catch((error: unknown) => {
			select.value = team.generation === null ? "" : String(team.generation);
			new Notice(`Couldn't set the generation: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	function sprites(team: TeamNote): (string | null)[] {
		return team.members.map((name) => rowsByName.get(name)?.spriteDataUri ?? null);
	}
</script>

{#snippet teamList()}
	<nav class="team-list" aria-label="Teams">
		<div class="team-list-header">
			<button type="button" class="back-button" onclick={onBackToTable}>&larr; Back to list</button>
			<h2 class="team-list-title">Teams</h2>
		</div>
		{#if listed.length === 0}
			<div class="lk-empty-state">
				<p class="lk-empty-state__title">No teams yet</p>
				<p class="lk-empty-state__description">
					A note with <code>pokedex: team</code> in its properties is a team: add <code>generation</code> and a
					<code>members</code> list of Pokémon names.
				</p>
			</div>
		{:else}
			<ul>
				{#each listed as { team, label } (team.path)}
					<li>
						<button
							type="button"
							class="team-row"
							aria-current={team.path === openPath ? "page" : undefined}
							onclick={() => onOpenTeam(team.path)}
						>
							<span class="team-row-name">{label}</span>
							<span class="team-row-gen" class:missing={team.generation === null}>
								{team.generation === null ? "no generation" : genLabel(team.generation)}
							</span>
							<span class="team-row-sprites">
								{#each sprites(team) as uri, i (i)}
									{#if uri}
										<img src={uri} alt="" class="mini-sprite" />
									{:else}
										<span class="mini-sprite empty"></span>
									{/if}
								{/each}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</nav>
{/snippet}

{#snippet openTeam(team: TeamNote, label: string)}
	<section class="team">
		{#if phone}
			<button type="button" class="back-button" onclick={onBackToTeams}>&larr; Teams</button>
		{/if}
		<header class="team-title">
			<h2>{label}</h2>
			<!-- Missing or invalid: the same dropdown as a warning, "Set
			generation", offering only the enabled generations. -->
			<select
				class="dropdown generation-pill"
				class:unset={team.generation === null}
				aria-label={team.generation === null ? "Set generation" : "Generation"}
				value={team.generation === null ? "" : String(team.generation)}
				onchange={(e) => writeGeneration(team, e.currentTarget)}
			>
				{#if team.generation === null}
					<option value="" disabled>Set generation</option>
				{/if}
				{#each generationChoices(team.generation) as id (id)}
					<option value={String(id)}>{genLabel(id)}</option>
				{/each}
			</select>
		</header>
		{#if team.warnings.length > 0}
			<ul class="team-warnings">
				{#each team.warnings as warning, i (i)}
					<li class="lk-chip lk-chip--warning">{describeTeamWarning(warning)}</li>
				{/each}
			</ul>
		{/if}
		{#if roster.length === 0}
			<p class="team-empty">No members yet: add Pokémon names to the note's <code>members</code> list.</p>
		{:else}
			<ol class="roster">
				{#each roster as member (member.slot)}
					<li class="member-card">
						{#if member.row?.spriteDataUri}
							<img src={member.row.spriteDataUri} alt="" class="member-sprite" />
						{:else}
							<span class="member-sprite empty"></span>
						{/if}
						<span class="member-name">{member.row ? formatPokemonDisplayName(member.row) : member.name}</span>
						{#if member.types}
							<span class="member-types">
								{#each member.types as type (type)}
									<TypeBadge {type} useIcon={useTypeIcons} compact />
								{/each}
							</span>
						{/if}
					</li>
				{/each}
			</ol>
		{/if}
	</section>
{/snippet}

<div class="team-screen" class:phone>
	{#if phone}
		{#if openPath === null}
			{@render teamList()}
		{:else if open}
			{@render openTeam(open.team, open.label)}
		{:else}
			{@render missingTeam()}
		{/if}
	{:else}
		{@render teamList()}
		{#if openPath === null}
			<div class="lk-empty-state">
				<p class="lk-empty-state__description">Choose a team.</p>
			</div>
		{:else if open}
			{@render openTeam(open.team, open.label)}
		{:else}
			{@render missingTeam()}
		{/if}
	{/if}
</div>

<!-- A path with no team: the note was deleted, renamed or stopped being a
team. #62 words each case; until then one state with a way back. -->
{#snippet missingTeam()}
	<div class="lk-empty-state">
		<p class="lk-empty-state__title">Team not found</p>
		<p class="lk-empty-state__description">{openPath}</p>
		<div class="lk-empty-state__action">
			<button type="button" class="lk-button" onclick={onBackToTeams}>Back to teams</button>
		</div>
	</div>
{/snippet}

<style>
	.team-screen {
		display: grid;
		grid-template-columns: minmax(200px, 260px) minmax(0, 1fr);
		gap: var(--lk-space-5);
		align-items: start;
	}
	.team-screen.phone {
		grid-template-columns: minmax(0, 1fr);
	}
	h2 {
		margin: 0;
		/* The alias layer has no type steps (root CLAUDE.md, Styles). */
		font-size: 1.25em;
	}
	.team-list-header {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--lk-space-2);
		margin-bottom: var(--lk-space-3);
	}
	.team-list ul,
	.roster,
	.team-warnings {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.team-list ul {
		display: flex;
		flex-direction: column;
		gap: var(--lk-space-1);
	}
	/* button.team-row: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). */
	button.team-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: "name gen" "sprites sprites";
		gap: 2px var(--lk-space-2);
		width: 100%;
		height: auto;
		padding: var(--lk-space-2);
		border: 1px solid var(--lk-border);
		border-radius: var(--lk-radius-m);
		background: transparent;
		box-shadow: none;
		color: var(--lk-text);
		text-align: left;
		cursor: pointer;
	}
	button.team-row:hover {
		background: var(--lk-surface-hover);
	}
	button.team-row[aria-current="page"] {
		border-color: var(--lk-border-strong);
		background: color-mix(in srgb, var(--lk-text) 8%, transparent);
	}
	.team-row-name {
		grid-area: name;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}
	.team-row-gen {
		grid-area: gen;
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
	.team-row-gen.missing {
		color: var(--lk-warning);
	}
	.team-row-sprites {
		grid-area: sprites;
		display: flex;
		flex-wrap: wrap;
		min-height: 32px;
	}
	.mini-sprite {
		width: 32px;
		height: 32px;
		image-rendering: pixelated;
	}
	.mini-sprite.empty {
		display: inline-block;
	}
	.team {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--lk-space-3);
		min-width: 0;
	}
	.team-title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--lk-space-2);
	}
	/* Obsidian's .dropdown, shaped as a pill. The unset one is the warning:
	the team has no generation the plugin can use. */
	.generation-pill {
		border-radius: 999px;
	}
	.generation-pill.unset {
		border: 1px solid var(--lk-warning);
		background-color: var(--lk-warning-soft);
		color: var(--lk-text);
	}
	.team-warnings {
		display: flex;
		flex-wrap: wrap;
		gap: var(--lk-space-1);
	}
	.team-empty {
		margin: 0;
		color: var(--lk-text-muted);
	}
	.roster {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		gap: var(--lk-space-2);
		width: 100%;
	}
	.member-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--lk-space-1);
		padding: var(--lk-space-2);
		border: 1px solid var(--lk-border-strong);
		border-radius: var(--lk-radius-m);
	}
	.member-sprite {
		width: 72px;
		height: 72px;
		image-rendering: pixelated;
	}
	.member-sprite.empty {
		display: block;
	}
	/* PokeAPI names are lower-case; the table capitalizes them the same way. */
	.member-name {
		font-weight: 600;
		text-transform: capitalize;
		text-align: center;
	}
	.member-types {
		display: flex;
		gap: 4px;
	}
</style>
