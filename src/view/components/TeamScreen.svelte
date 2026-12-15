<script lang="ts">
	import { Menu, Notice } from "obsidian";
	import { onMount, untrack } from "svelte";
	import { SvelteMap } from "svelte/reactivity";
	import { GENERATIONS } from "../../data/constants";
	import type { EvolutionNode, PokedexTableRow } from "../../data/types";
	import { evolutionStrip, type EvolutionStrip, type StripStage } from "../../utils/evolutionStrip";
	import { formatPokemonDisplayName, pokemonNameText } from "../../utils/pokemonDisplay";
	import { describeTeamWarning, labelTeams, type TeamNote } from "../../utils/teamNote";
	import { analyseTeam, formatMultiplier, type TeamAnalysis, type TeamMemberState } from "../../utils/teamAnalysis";
	import { indexRowsByPokemonName } from "../../utils/teamRoster";
	import { teamScreenOutcome } from "../DetailNavigationState";
	import type { TeamSource } from "../VaultTeams";
	import TypeBadge from "./TypeBadge.svelte";
	import TeamQuickAdd from "./TeamQuickAdd.svelte";

	// The Team list and one open Team (CONTEXT.md). Each is a View history
	// entry (PokedexApp turns the callbacks into records). A wide pane shows the
	// list beside the open team; a phone shows them as separate screens.
	// Nothing here reads Active Gen: a team's typing and type chart are its own
	// generation's (utils/teamAnalysis.ts).
	let {
		teams, rows, loadEvolutionChain, enabledGenerations, loading, retrying, onRetry, onOpenSettings, useTypeIcons, phone, openPath,
		onOpenTeam, onBackToTeams, onBackToTable,
	}: {
		teams: TeamSource;
		// The loaded browse rows, unscoped: each member's row is found by its
		// PokeAPI name and scoped to the team's generation.
		rows: PokedexTableRow[];
		// A member's evolution chain, scoped to its variety, for its card's
		// strip (the repository's getScopedEvolutionChain); null on failure.
		loadEvolutionChain: (id: number) => Promise<EvolutionNode | null>;
		enabledGenerations: readonly number[];
		// The browse load is still streaming rows in: a member with no row yet
		// is loading, not failed.
		loading: boolean;
		// The browse load's Retry (PokedexApp's retryFailed), and whether it runs.
		retrying: boolean;
		onRetry: () => void;
		// Opens the plugin's settings tab, where generations are turned on.
		onOpenSettings: () => void;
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
	// A team record whose path holds no team (deleted, or no longer `pokedex:
	// team`). Re-read with every vault change through `open`, so a note restored
	// from trash or given the property back opens again by itself. "open" here
	// is only the moment before the debounced re-read lists a renamed note.
	const gone = $derived.by(() => {
		if (openPath === null || open) return null;
		const outcome = teamScreenOutcome(openPath, (path) => teams.status(path));
		return outcome.kind === "open" ? null : outcome;
	});
	const rowsByName = $derived(indexRowsByPokemonName(rows));
	const teamView = $derived(open ? analyseTeam(open.team, { rows: rowsByName, enabledGenerations }) : null);
	const roster = $derived(teamView?.members ?? []);
	// Members whose fetch failed: one Retry for all of them in the warnings
	// row, like browse's banner, not one per card. It retries every missing
	// browse row, these among them.
	const failedCount = $derived(loading ? 0 : roster.filter((m) => m.uncounted === "not-loaded").length);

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

	// Quick-add's select: the row's canonical PokeAPI name, at the end. The
	// note's re-read draws the new card.
	function addMember(team: TeamNote, row: PokedexTableRow) {
		teams.addMember(team.path, row.pokemonName).catch((error: unknown) => {
			new Notice(`Couldn't add ${pokemonNameText(row)}: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	// Each member's scoped evolution chain by its row's id, asked for once per id
	// while the screen is open: null while loading and when there is none,
	// both drawn as no strip. Untracked, so the effect follows the roster only.
	const chains = new SvelteMap<number, EvolutionNode | null>();
	const rowsById = $derived(new Map(rows.map((row) => [row.id, row])));
	$effect(() => {
		const ids = roster.flatMap((member) => (member.row ? [member.row.id] : []));
		untrack(() => {
			for (const id of ids) {
				if (chains.has(id)) continue;
				chains.set(id, null);
				void loadEvolutionChain(id).then((chain) => chains.set(id, chain));
			}
		});
	});

	function stripOf(member: TeamMemberState, team: TeamNote): EvolutionStrip | null {
		const chain = member.row ? chains.get(member.row.id) : undefined;
		return member.row && chain ? evolutionStrip(chain, member.row.id, rowsById, team.generation) : null;
	}

	// The stage's name as text no CSS capitalizes (a title, a menu item).
	function stageTitle(stage: StripStage, team: TeamNote): string {
		const name = pokemonNameText(stage);
		if (stage.laterGeneration && team.generation !== null) return `${name} · not in Gen ${team.generation}`;
		return stage.pokemonName === null ? `${name} · not loaded` : name;
	}

	// Tapping a stage swaps that member for it in the same slot; the note's
	// re-read draws the new card.
	function replaceWith(team: TeamNote, member: TeamMemberState, stage: StripStage) {
		const to = stage.pokemonName;
		if (to === null || stage.current) return;
		teams.replaceMember(team.path, member.slot, member.name, to).catch((error: unknown) => {
			new Notice(`Couldn't swap in ${pokemonNameText(stage)}: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	// "+N": the line's other branches, under the chip as the detail screen's
	// team button opens its menu; on a phone Obsidian's bottom sheet.
	function openBranches(anchor: HTMLElement, team: TeamNote, member: TeamMemberState, branches: readonly StripStage[]) {
		const menu = new Menu();
		for (const stage of branches) {
			menu.addItem((item) =>
				item
					.setTitle(stageTitle(stage, team))
					.setDisabled(stage.pokemonName === null)
					.onClick(() => replaceWith(team, member, stage)),
			);
		}
		const rect = anchor.getBoundingClientRect();
		menu.showAtPosition({ x: rect.left, y: rect.bottom }, anchor.ownerDocument);
	}

	// "Did you mean pikachu?": rewrites that `members` entry in place.
	function acceptSuggestion(team: TeamNote, member: TeamMemberState, suggestion: string) {
		teams.replaceMember(team.path, member.slot, member.name, suggestion).catch((error: unknown) => {
			new Notice(`Couldn't change ${member.name}: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	function memberLabel(member: TeamMemberState): string {
		return member.row ? formatPokemonDisplayName(member.row) : member.name;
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
		{#if team.warnings.length > 0 || (teamView?.warnings.length ?? 0) > 0 || failedCount > 0}
			<ul class="team-warnings">
				{#each team.warnings as warning, i (i)}
					<li class="lk-chip lk-chip--warning">{describeTeamWarning(warning)}</li>
				{/each}
				{#each teamView?.warnings ?? [] as warning (warning)}
					<li class="lk-chip lk-chip--warning">{warning}</li>
				{/each}
				{#if failedCount > 0}
					<li>
						<button type="button" class="lk-button retry-button" onclick={onRetry} disabled={retrying}>
							{retrying ? "Retrying..." : `Retry ${failedCount}`}
						</button>
					</li>
				{/if}
			</ul>
		{/if}
		<TeamQuickAdd {rows} generation={team.generation} onAdd={(row) => addMember(team, row)} />
		{#if roster.length === 0}
			<p class="team-empty">No members yet: add one above, or from a Pokémon's menu in the list.</p>
		{:else}
			<ol class="roster">
				{#each roster as member (member.slot)}
					<li
						class="member-card"
						class:uncounted={member.uncounted !== null && member.uncounted !== "unknown"}
						class:unknown={member.uncounted === "unknown"}
					>
						{#if member.row?.spriteDataUri}
							<img src={member.row.spriteDataUri} alt="" class="member-sprite" />
						{:else}
							<span class="member-sprite empty"></span>
						{/if}
						<span class="member-name">{memberLabel(member)}</span>
						{#if member.types}
							<span class="member-types">
								{#each member.types as type (type)}
									<TypeBadge {type} useIcon={useTypeIcons} compact />
								{/each}
							</span>
						{/if}
						{#if member.uncounted === "later-generation" && team.generation !== null}
							<span class="lk-chip lk-chip--warning">not in Gen {team.generation}</span>
						{:else if member.uncounted === "unknown"}
							<span class="unknown-label">Unknown Pokémon</span>
							{#if member.suggestion}
								{@const suggestion = member.suggestion}
								<button type="button" class="lk-button suggestion" onclick={() => acceptSuggestion(team, member, suggestion)}>
									Did you mean {suggestion}?
								</button>
							{/if}
						{:else if member.uncounted === "generation-off" && member.memberGeneration !== null}
							<button type="button" class="lk-chip lk-chip--warning gen-off-chip" title="Open settings" onclick={onOpenSettings}>
								Gen {member.memberGeneration} is off
							</button>
						{:else if member.uncounted === "not-loaded"}
							<span class="lk-chip" class:lk-chip--warning={!loading}>{loading ? "Loading..." : "Couldn't load"}</span>
						{/if}
						{#if member.row}
							{@const strip = stripOf(member, team)}
							{#if strip}
								{@render evolutionStripView(team, member, strip)}
							{/if}
						{/if}
					</li>
				{/each}
			</ol>
		{/if}
		{#if teamView?.analysis}
			{@render analysis(teamView.analysis)}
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

<!-- A member's evolution line: its pre-evolutions, itself (ringed) and the
stages after it up to a branch, then "+N" for the line's other branches. A
stage later than the team's generation is dashed and faded, with a "not in
Gen N" note under the strip (titles have no hover on a phone) unless the
member's own chip already says it; it can still be chosen. -->
{#snippet evolutionStripView(team: TeamNote, member: TeamMemberState, strip: EvolutionStrip)}
	<div class="evo-strip" role="group" aria-label="Evolutions">
		{#each strip.stages as stage (stage.id)}
			<button
				type="button"
				class="evo-stage"
				class:current={stage.current}
				class:later={stage.laterGeneration}
				aria-current={stage.current ? "true" : undefined}
				aria-label={stageTitle(stage, team)}
				title={stageTitle(stage, team)}
				disabled={stage.current || stage.pokemonName === null}
				onclick={() => replaceWith(team, member, stage)}
			>
				{#if stage.sprite}
					<img src={stage.sprite} alt="" class="evo-sprite" />
				{:else}
					<span class="evo-sprite empty">{stage.name.slice(0, 2)}</span>
				{/if}
			</button>
		{/each}
		{#if strip.branches.length > 0}
			<button
				type="button"
				class="evo-more"
				aria-label={`${strip.branches.length} more evolutions`}
				onclick={(e) => openBranches(e.currentTarget, team, member, strip.branches)}
			>+{strip.branches.length}</button>
		{/if}
	</div>
	{#if team.generation !== null && member.uncounted !== "later-generation" && strip.stages.some((s) => s.laterGeneration)}
		<p class="evo-note">Dashed: not in Gen {team.generation}</p>
	{/if}
{/snippet}

<!-- The Team analysis (CONTEXT.md), types only. The defence table keeps one
column per member plus W/R/I, so it must fit a phone leaf without scrolling
sideways (#51): 3-letter type badges and small sprites. -->
{#snippet analysis(result: TeamAnalysis)}
	<section class="team-analysis">
		<ul class="headlines">
			{#each result.headlines as line (line)}
				<li>{line}</li>
			{/each}
		</ul>
		<table class="matchups defence">
			<caption>Defence</caption>
			<thead>
				<tr>
					<th scope="col"><span class="visually-hidden">Attacking type</span></th>
					{#each roster as member (member.slot)}
						<th scope="col" class="member-col" class:uncounted={member.uncounted !== null} title={memberLabel(member)}>
							{#if member.row?.spriteDataUri}
								<img src={member.row.spriteDataUri} alt={memberLabel(member)} class="table-sprite" />
							{:else}
								<span class="table-sprite empty">{member.name.slice(0, 2)}</span>
							{/if}
						</th>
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
								class:resist={value !== null && value < 1}
								class:uncounted={(roster[slot]?.uncounted ?? null) !== null}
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
		<table class="matchups coverage">
			<caption>STAB coverage</caption>
			<thead>
				<tr>
					<th scope="col"><span class="visually-hidden">Defending type</span></th>
					<th scope="col">Best</th>
					<th scope="col">From</th>
				</tr>
			</thead>
			<tbody>
				{#each result.coverage as row (row.type)}
					<tr class:no-hit={row.noSuperEffective && !row.walled} class:walled={row.walled}>
						<th scope="row" title={row.type}><TypeBadge type={row.type} useIcon={useTypeIcons} compact abbreviated /></th>
						<td class="mult" class:weak={row.best > 1}>{formatMultiplier(row.best, false)}</td>
						<td class="hitters">
							{#each row.bestSlots as slot (slot)}
								{@const member = roster[slot]}
								{#if member?.row?.spriteDataUri}
									<img src={member.row.spriteDataUri} alt={memberLabel(member)} title={memberLabel(member)} class="table-sprite" />
								{:else if member}
									<span class="table-sprite empty" title={memberLabel(member)}>{member.name.slice(0, 2)}</span>
								{/if}
							{/each}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="legend">
			<span class="legend-mark no-hit"></span>No super-effective hit
			<span class="legend-mark walled"></span>Walled
		</p>
		<p class="footnote">{result.footnote}</p>
	</section>
{/snippet}

<!-- A team record whose path holds no team: the note was deleted, or no
longer says `pokedex: team` (teamScreenOutcome). A renamed note never lands
here: its record already moved to the new path (TeamRenames). -->
{#snippet missingTeam()}
	{#if gone}
		<div class="lk-empty-state">
			{#if gone.kind === "deleted"}
				<p class="lk-empty-state__title">Team deleted</p>
				<p class="lk-empty-state__description">{gone.name} is no longer in the vault.</p>
			{:else}
				<p class="lk-empty-state__title">{gone.name} is no longer a team</p>
				<p class="lk-empty-state__description">Its note no longer has <code>pokedex: team</code> in its properties.</p>
			{/if}
			<div class="lk-empty-state__action">
				<button type="button" class="lk-button" onclick={onBackToTeams}>Back to teams</button>
			</div>
		</div>
	{/if}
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
	.evo-strip {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 2px;
	}
	/* button.evo-stage: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). */
	button.evo-stage,
	button.evo-more {
		height: auto;
		min-height: 0;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 999px;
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
		border-color: var(--lk-accent);
		box-shadow: 0 0 0 1px var(--lk-accent);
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
		width: 32px;
		height: 32px;
		image-rendering: pixelated;
	}
	.evo-sprite.empty {
		font-size: 0.7em;
		line-height: 32px;
		text-align: center;
		text-transform: capitalize;
		color: var(--lk-text-muted);
	}
	.evo-note {
		margin: 0;
		color: var(--lk-text-muted);
		font-size: 0.75em;
	}
	button.evo-more {
		padding: 0 var(--lk-space-2);
		border-color: var(--lk-border-strong);
		font-size: 0.8em;
		line-height: 24px;
	}
	.member-card.uncounted {
		border-style: dashed;
		opacity: 0.55;
	}
	/* Not faded like the uncounted: the card is there to be fixed. */
	.member-card.unknown {
		border-color: var(--lk-danger);
		background: var(--lk-danger-soft);
	}
	/* The name as the note has it (trimmed, lower-cased): no capitalize, so
	it reads as the slug it failed to match. */
	.member-card.unknown .member-name {
		text-transform: none;
	}
	.unknown-label {
		color: var(--lk-danger);
		font-size: 0.85em;
		font-weight: 600;
	}
	button.suggestion {
		height: auto;
		white-space: normal;
		font-size: 0.85em;
	}
	/* button.gen-off-chip: the warning chip on a button. Obsidian's button
	rules otherwise win its background and shadow (root CLAUDE.md, Styles). */
	button.gen-off-chip {
		height: auto;
		background: var(--lk-warning-soft);
		box-shadow: none;
		color: var(--lk-text);
		cursor: pointer;
	}
	.team-analysis {
		display: flex;
		flex-direction: column;
		gap: var(--lk-space-3);
		width: 100%;
	}
	.headlines {
		margin: 0;
		padding-left: 1.2em;
		font-weight: 600;
	}
	/* Obsidian's table rules stretch a table to the full width. */
	table.matchups {
		width: auto;
		border-collapse: collapse;
		font-size: 0.85em;
		font-variant-numeric: tabular-nums;
	}
	.matchups caption {
		text-align: left;
		font-weight: 600;
		padding-bottom: var(--lk-space-1);
	}
	.matchups th,
	.matchups td {
		padding: 1px 2px;
		text-align: center;
		border-bottom: 1px solid var(--lk-border);
	}
	.matchups th[scope="row"] {
		text-align: left;
		padding-right: var(--lk-space-1);
	}
	.member-col,
	.mult {
		width: 28px;
		min-width: 28px;
	}
	.count-col,
	.count {
		width: 20px;
		color: var(--lk-text-muted);
	}
	.weak-count {
		border-left: 1px solid var(--lk-border-strong);
	}
	.table-sprite {
		display: inline-block;
		width: 26px;
		height: 26px;
		image-rendering: pixelated;
		vertical-align: middle;
	}
	.table-sprite.empty {
		font-size: 0.75em;
		line-height: 26px;
		color: var(--lk-text-muted);
	}
	.mult.weak {
		color: var(--lk-danger);
		font-weight: 600;
	}
	.mult.resist {
		color: var(--lk-success);
	}
	.matchups .uncounted {
		opacity: 0.4;
	}
	tr.shared .weak-count,
	.legend-mark.shared {
		background: var(--lk-danger-soft);
		color: var(--lk-danger);
		font-weight: 600;
	}
	tr.unresisted .resist-count,
	.legend-mark.unresisted,
	tr.no-hit .mult,
	.legend-mark.no-hit {
		background: var(--lk-warning-soft);
		box-shadow: inset 0 0 0 1px var(--lk-warning);
	}
	tr.walled .mult,
	.legend-mark.walled {
		background: var(--lk-danger-soft);
	}
	.hitters {
		text-align: left;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--lk-space-1) var(--lk-space-2);
		margin: 0;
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
