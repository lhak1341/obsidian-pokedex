<script lang="ts">
	import { Menu, Notice } from "obsidian";
	import { onMount, untrack } from "svelte";
	import { SvelteMap, SvelteSet } from "svelte/reactivity";
	import { GENERATIONS, TYPE_COLORS } from "../../data/constants";
	import { HELD_ITEMS_FROM_GEN } from "../../data/holdableItems";
	import type { EvolutionNode, MoveDetail, MoveEntry, PokedexTableRow } from "../../data/types";
	import { evolutionStrip, type EvolutionStrip, type StripStage } from "../../utils/evolutionStrip";
	import { formatItemName, formatPokemonDisplayName, pokemonNameText } from "../../utils/pokemonDisplay";
	import { ABILITIES_FROM_GEN, describeTeamWarning, labelTeams, MOVE_SLOTS, type TeamNote, teamGames } from "../../utils/teamNote";
	import { analyseTeam, formatMultiplier, type MemberItem, type MemberMove, type TeamAnalysis, type TeamMemberState } from "../../utils/teamAnalysis";
	import { indexRowsByPokemonName } from "../../utils/teamRoster";
	import { teamScreenOutcome } from "../DetailNavigationState";
	import { provideScreenRoot } from "../domPosition";
	import type { TeamSource } from "../VaultTeams";
	import { getScroller } from "../viewportWatch";
	import TypeBadge from "./TypeBadge.svelte";
	import TeamAbilityPicker from "./TeamAbilityPicker.svelte";
	import ItemImage from "./ItemImage.svelte";
	import TeamItemPicker from "./TeamItemPicker.svelte";
	import TeamMovePicker from "./TeamMovePicker.svelte";
	import TeamQuickAdd from "./TeamQuickAdd.svelte";

	// The Team list and one open Team (CONTEXT.md). Each is a View history
	// entry (PokedexApp turns the callbacks into records). A wide pane shows the
	// list beside the open team; a phone shows them as separate screens.
	// Nothing here reads Active Gen: a team's typing and type chart are its own
	// generation's (utils/teamAnalysis.ts).
	let {
		teams, rows, loadEvolutionChain, loadLearnset, loadMoveDetail, loadMoveDetails, loadAbilityDescription, loadItemImage, enabledGenerations, loading, retrying, onRetry, onOpenSettings, useTypeIcons,
		useCategoryIcons, phone, openPath,
		onOpenTeam, onBackToTeams, onBackToTable,
	}: {
		teams: TeamSource;
		// The loaded browse rows, unscoped: each member's row is found by its
		// PokeAPI name and scoped to the team's generation.
		rows: PokedexTableRow[];
		// A member's evolution chain, scoped to its variety, for its card's
		// strip (the repository's getScopedEvolutionChain); null on failure.
		loadEvolutionChain: (id: number) => Promise<EvolutionNode | null>;
		// A member's learnset by its row's id (the repository's getLearnset),
		// null on failure, so none of its moves is flagged.
		loadLearnset: (id: number) => Promise<MoveEntry[] | null>;
		// One move's cached details (the repository's getMoveDetails), rejecting
		// when it can't load.
		loadMoveDetail: (name: string) => Promise<MoveDetail>;
		// A whole learnset's details for the move picker, each reported as it
		// loads (the repository's getMoveDetailsForMoves); a failure is skipped.
		loadMoveDetails: (names: string[], onResult: (name: string, detail: MoveDetail) => void) => Promise<void>;
		// An ability's description for the ability picker's Info popovers (the
		// repository's getAbilityDescription).
		loadAbilityDescription: (name: string) => Promise<string | null>;
		// A held item's image, by its PokeAPI name, for the item chip and picker
		// (the repository's getItemImage); rejects when it can't load.
		loadItemImage: (name: string) => Promise<string>;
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
		useCategoryIcons: boolean;
		phone: boolean;
		// The team record's path, or null on the team-list record.
		openPath: string | null;
		onOpenTeam: (path: string) => void;
		onBackToTeams: () => void;
		onBackToTable: () => void;
	} = $props();

	// The move picker's Info popovers are placed against the screen.
	let rootEl = $state<HTMLElement>();
	provideScreenRoot(() => rootEl);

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
	// Each move's details by name, asked for once while the screen is open:
	// null when the load failed (Retry asks again), missing while it loads.
	const moveDetails = new SvelteMap<string, MoveDetail | null>();
	// Each member's learnset by its PokeAPI name, once loaded; a failed load
	// stays missing, and nothing of that member's is flagged.
	const learnsets = new SvelteMap<string, MoveEntry[]>();
	// Only read untracked (the effect below), so being reactive costs nothing.
	const askedLearnsets = new SvelteSet<string>();
	// Learnsets that couldn't load: the move picker says so, and asks again
	// when it next opens. Nothing else retries them.
	const failedLearnsets = new SvelteSet<string>();
	function requestLearnset(row: PokedexTableRow) {
		if (askedLearnsets.has(row.pokemonName)) return;
		askedLearnsets.add(row.pokemonName);
		failedLearnsets.delete(row.pokemonName);
		void loadLearnset(row.id).then((learnset) => {
			if (learnset) learnsets.set(row.pokemonName, learnset);
			else failedLearnsets.add(row.pokemonName);
		});
	}
	const teamView = $derived(
		open ? analyseTeam(open.team, { rows: rowsByName, enabledGenerations, moveDetails, learnsets }) : null,
	);
	const roster = $derived(teamView?.members ?? []);

	// Moves asked for and not yet answered, so the effect asks once.
	const pendingMoves = new SvelteSet<string>();
	function requestMove(name: string) {
		pendingMoves.add(name);
		void loadMoveDetail(name).then(
			(detail) => moveDetails.set(name, detail),
			() => moveDetails.set(name, null),
		).finally(() => pendingMoves.delete(name));
	}

	// Untracked, so the effect follows the roster only.
	$effect(() => {
		const wanted = roster.flatMap((m) => m.moveNames);
		const withMoves = roster.flatMap((m) => (m.row && m.moveNames.length > 0 ? [m.row] : []));
		untrack(() => {
			for (const name of wanted) {
				if (moveDetails.has(name) || pendingMoves.has(name)) continue;
				requestMove(name);
			}
			for (const row of withMoves) requestLearnset(row);
		});
	});
	// Members whose fetch failed, and moves whose details failed: one Retry
	// for all of them in the warnings row, like browse's banner, not one per
	// card. It retries every missing browse row, these members among them,
	// and asks again for every failed move.
	const failedMembers = $derived(loading ? 0 : roster.filter((m) => m.uncounted === "not-loaded").length);
	const failedMoveNames = $derived([...new Set((teamView?.failedMoves ?? []).map((f) => f.move))]);
	const failedCount = $derived(failedMembers + failedMoveNames.length);
	// Hand-written moves the member can't learn in the team's game: kept,
	// counted, and each named in the warnings row (a title has no hover on a
	// phone).
	const illegalMoves = $derived(roster.flatMap((m) => m.moves.filter((move) => move.illegal).map((move) => ({ member: m, move }))));
	// Hand-written abilities the species can't have in the team's generation:
	// kept, counted, and named in the warnings row the same way.
	const illegalAbilities = $derived(roster.flatMap((m) => (m.ability?.illegal ? [{ member: m, ability: m.ability.name }] : [])));
	// Hand-written items that aren't held items, or not yet in the team's
	// generation: kept, and named in the warnings row the same way.
	const illegalItems = $derived(roster.flatMap((m) => (m.item?.illegal ? [{ member: m, item: m.item }] : [])));

	function retry() {
		if (failedMembers > 0) onRetry();
		for (const name of failedMoveNames) {
			moveDetails.delete(name);
			requestMove(name);
		}
	}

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

	// The game pill writes `game` at once, as the generation pill writes
	// `generation`; a failed write puts the select back.
	function writeGame(team: TeamNote, select: HTMLSelectElement, shown: string) {
		const game = select.value;
		if (game === shown) return;
		teams.setGame(team.path, game).catch((error: unknown) => {
			select.value = shown;
			new Notice(`Couldn't set the game: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	function gameLabel(team: TeamNote, game: string | null): string {
		return (team.generation !== null ? teamGames(team.generation).find((g) => g.key === game)?.label : undefined) ?? game ?? "";
	}

	// A PokeAPI move name as text no CSS capitalizes (a warning, a menu). The
	// name is hand-written, so formatItemName skips empty words.
	const moveText = formatItemName;

	// "+" for each slot past the member's moves, up to four.
	function emptySlots(member: TeamMemberState): number[] {
		return Array.from({ length: Math.max(0, MOVE_SLOTS - member.moves.length) }, (_, i) => i);
	}

	function moveTitle(move: MemberMove, member: TeamMemberState, team: TeamNote): string {
		const name = moveText(move.name);
		if (move.status === "failed") return `${name} · couldn't load, not counted`;
		if (move.status === "loading") return `${name} · loading`;
		const type = move.shown ? ` · ${move.shown.type}${move.shown.category === "status" ? ", status" : ""}` : "";
		return move.illegal ? `${name}${type} · ${memberText(member)} can't learn it in ${gameLabel(team, teamView?.game ?? null)}` : `${name}${type}`;
	}

	// A filled slot's menu, under the chip; on a phone Obsidian's bottom sheet.
	function openMoveMenu(anchor: HTMLElement, team: TeamNote, member: TeamMemberState, move: MemberMove) {
		const menu = new Menu();
		if (canPickMoves(team, member)) {
			menu.addItem((item) =>
				item
					.setTitle(`Replace ${moveText(move.name)}`)
					.setIcon("replace")
					.onClick(() => openPicker(team, member, move.name)),
			);
		}
		menu.addItem((item) =>
			item
				.setTitle(`Remove ${moveText(move.name)}`)
				.setIcon("trash-2")
				.onClick(() => {
					teams.removeMove(team.path, member.slot, member.name, move.name).catch((error: unknown) => {
						new Notice(`Couldn't remove ${moveText(move.name)}: ${error instanceof Error ? error.message : String(error)}`);
					});
				}),
		);
		const rect = anchor.getBoundingClientRect();
		menu.showAtPosition({ x: rect.left, y: rect.bottom }, anchor.ownerDocument);
	}

	// The ability chip shows from the first generation with abilities; on a
	// Gen 1-2 team a written one is ignored and warned about (readTeamNote).
	function showsAbility(team: TeamNote): boolean {
		return team.generation !== null && team.generation >= ABILITIES_FROM_GEN;
	}

	function abilityTitle(member: TeamMemberState, team: TeamNote): string {
		const ability = member.ability;
		if (!ability) return "Choose an ability";
		const name = formatItemName(ability.name);
		if (ability.illegal) return `${name} · ${memberText(member)} can't have it in Gen ${team.generation ?? ""}`;
		return ability.written ? name : `${name} · its only ability in Gen ${team.generation ?? ""}`;
	}

	// The ability picker (TeamAbilityPicker), inside one member's card. Not a
	// View history entry; it closes on a pick, and when its member leaves
	// that slot.
	let abilityPicker = $state<{ path: string; slot: number; name: string } | null>(null);
	$effect(() => {
		const target = abilityPicker;
		if (!target) return;
		const member = open?.team.path === target.path ? roster[target.slot] : undefined;
		if (!member || member.name !== target.name) abilityPicker = null;
	});

	function toggleAbilityPicker(team: TeamNote, member: TeamMemberState) {
		const isOpen = abilityPicker?.path === team.path && abilityPicker.slot === member.slot;
		abilityPicker = isOpen ? null : { path: team.path, slot: member.slot, name: member.name };
	}

	// The note's re-read draws the new chip.
	function writeAbility(team: TeamNote, member: TeamMemberState, ability: string | null) {
		abilityPicker = null;
		teams.setAbility(team.path, member.slot, member.name, ability).catch((error: unknown) => {
			const what = ability === null ? "remove the ability" : `set ${formatItemName(ability)}`;
			new Notice(`Couldn't ${what}: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	// The item chip shows from the first generation with held items; on a
	// Gen 1 team a written one is ignored and warned about (readTeamNote).
	function showsItem(team: TeamNote): boolean {
		return team.generation !== null && team.generation >= HELD_ITEMS_FROM_GEN;
	}

	// An item's name as the game prints it: the table's, else the slug as
	// written, split into words.
	function itemText(item: MemberItem): string {
		return item.known?.label ?? formatItemName(item.name);
	}

	function itemTitle(member: TeamMemberState, team: TeamNote): string {
		const item = member.item;
		if (!item) return "Choose a held item";
		return item.illegal ? `${itemText(item)} · ${itemWarning(member, item, team)}` : itemText(item);
	}

	function itemWarning(member: TeamMemberState, item: MemberItem, team: TeamNote): string {
		return item.illegal === "unknown"
			? `${memberText(member)}'s item ${itemText(item)} isn't a held item`
			: `${memberText(member)} can't hold ${itemText(item)} in Gen ${team.generation ?? ""}: it's from Gen ${item.known?.generation ?? ""}`;
	}

	// The item picker (TeamItemPicker): one member's. Not a View history
	// entry. Under the roster when wide and the whole screen on a phone, as the
	// move picker is; only one of the two is open at a time. It closes on a
	// pick, and when its member leaves that slot.
	let itemPicker = $state<{ path: string; slot: number; name: string } | null>(null);
	const itemPickerMember = $derived(itemPicker && open?.team.path === itemPicker.path ? roster[itemPicker.slot] : undefined);
	$effect(() => {
		if (itemPicker && (!itemPickerMember || itemPickerMember.name !== itemPicker.name)) itemPicker = null;
	});

	function openItemPicker(team: TeamNote, member: TeamMemberState) {
		if (phone && picker === null && itemPicker === null) savedScroll = scrollerOf()?.scrollTop ?? null;
		picker = null;
		itemPicker = { path: team.path, slot: member.slot, name: member.name };
	}

	// The note's re-read draws the new chip.
	function writeItem(team: TeamNote, member: TeamMemberState, item: string | null) {
		itemPicker = null;
		teams.setItem(team.path, member.slot, member.name, item).catch((error: unknown) => {
			const what = item === null ? "remove the item" : `set ${formatItemName(item)}`;
			new Notice(`Couldn't ${what}: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	// The move picker (TeamMovePicker): one member's, adding to an empty slot
	// (`replacing` null) or replacing one move. Not a View history entry. It
	// closes when its member leaves that slot, when the replaced move is gone
	// (a replace landed), or when an add fills the fourth slot.
	interface PickerTarget {
		path: string;
		slot: number;
		name: string;
		replacing: string | null;
	}
	let picker = $state<PickerTarget | null>(null);
	const pickerMember = $derived(picker && open?.team.path === picker.path ? roster[picker.slot] : undefined);
	$effect(() => {
		if (!picker) return;
		const member = pickerMember;
		const done =
			!member ||
			member.name !== picker.name ||
			(picker.replacing !== null ? !member.moveNames.includes(picker.replacing) : member.moves.length >= MOVE_SLOTS);
		if (done) picker = null;
	});
	const pickerLearnset = $derived.by(() => {
		const row = pickerMember?.row;
		if (!row) return undefined;
		return learnsets.get(row.pokemonName) ?? (failedLearnsets.has(row.pokemonName) ? null : undefined);
	});
	// Moves picked and not yet written: not pickable twice meanwhile.
	const writingMoves = new SvelteSet<string>();

	// Moves are picked in a game the cached learnsets hold: none on Gens 1-2.
	function canPickMoves(team: TeamNote, member: TeamMemberState): boolean {
		return member.row !== null && team.generation !== null && teamGames(team.generation).length > 0;
	}

	function openPicker(team: TeamNote, member: TeamMemberState, replacing: string | null) {
		const row = member.row;
		if (!row) return;
		// A learnset that failed before is asked for again.
		if (failedLearnsets.has(row.pokemonName)) askedLearnsets.delete(row.pokemonName);
		requestLearnset(row);
		if (phone && picker === null && itemPicker === null) savedScroll = scrollerOf()?.scrollTop ?? null;
		itemPicker = null;
		picker = { path: team.path, slot: member.slot, name: member.name, replacing };
	}

	// Every move the picker lists, its details asked for once in a batch (the
	// repository's concurrency): the type column, the type filter and the
	// Info popovers read them. A failure stays missing ("…"), asked again when
	// the picker next shows it.
	const pickerPending = new SvelteSet<string>();
	$effect(() => {
		const learnset = pickerLearnset;
		const game = teamView?.game ?? null;
		if (!learnset || game === null) return;
		const names = [...new Set(learnset.filter((m) => m.versionGroup === game).map((m) => m.name))];
		untrack(() => {
			const wanted = names.filter((name) => !moveDetails.has(name) && !pickerPending.has(name));
			if (wanted.length === 0) return;
			for (const name of wanted) pickerPending.add(name);
			void loadMoveDetails(wanted, (name, detail) => moveDetails.set(name, detail)).finally(() => {
				for (const name of wanted) pickerPending.delete(name);
			});
		});
	});

	function pickMove(move: string) {
		const target = picker;
		if (!target) return;
		writingMoves.add(move);
		const write =
			target.replacing === null
				? teams.addMove(target.path, target.slot, target.name, move)
				: teams.replaceMove(target.path, target.slot, target.name, target.replacing, move);
		write
			.catch((error: unknown) => {
				new Notice(`Couldn't ${target.replacing === null ? "add" : "swap in"} ${moveText(move)}: ${error instanceof Error ? error.message : String(error)}`);
			})
			.finally(() => writingMoves.delete(move));
	}

	// At phone width the picker is the whole screen (a full-screen sheet): it
	// opens at the top, and closing it puts the team back where it was. The
	// position is read when the picker opens, before the swap: read after it,
	// the team was already gone and 120px came back as 17.5.
	const scrollerOf = getScroller();
	let savedScroll: number | null = null;
	$effect(() => {
		const sheetOpen = (picker !== null || itemPicker !== null) && phone;
		untrack(() => {
			const scroller = scrollerOf();
			if (!scroller) return;
			if (sheetOpen) scroller.scrollTop = 0;
			else if (savedScroll !== null) {
				scroller.scrollTop = savedScroll;
				savedScroll = null;
			}
		});
	});
	// Wide, it opens under the roster: brought into view.
	let pickerEl = $state<HTMLElement>();
	$effect(() => {
		if (pickerEl && !phone) pickerEl.scrollIntoView({ block: "nearest" });
	});
	let itemPickerEl = $state<HTMLElement>();
	$effect(() => {
		if (itemPickerEl && !phone) itemPickerEl.scrollIntoView({ block: "nearest" });
	});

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

	// The member's name as text no CSS capitalizes (a warning, a title).
	function memberText(member: TeamMemberState): string {
		return member.row ? pokemonNameText(member.row) : member.name;
	}

	function memberLabel(member: TeamMemberState): string {
		return member.row ? formatPokemonDisplayName(member.row) : member.name;
	}

	function sprites(team: TeamNote): (string | null)[] {
		return team.members.map((member) => rowsByName.get(member.name)?.spriteDataUri ?? null);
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
			<!-- The game the team's moves are judged in: the one written, else
			the generation's first, which a foreign `game` also falls back to
			(its warning is in the row below). None on Gens 1-2: no games kept. -->
			{#if team.generation !== null && teamView?.game && teamGames(team.generation).length > 0}
				{@const shownGame = teamView.game}
				<select
					class="dropdown generation-pill"
					aria-label="Game"
					value={shownGame}
					onchange={(e) => writeGame(team, e.currentTarget, shownGame)}
				>
					{#each teamGames(team.generation) as game (game.key)}
						<option value={game.key}>{game.label}</option>
					{/each}
				</select>
			{/if}
		</header>
		{#if team.warnings.length > 0 || (teamView?.warnings.length ?? 0) > 0 || failedCount > 0 || illegalMoves.length > 0 || illegalAbilities.length > 0 || illegalItems.length > 0}
			<ul class="team-warnings">
				{#each team.warnings as warning, i (i)}
					<li class="lk-chip lk-chip--warning">{describeTeamWarning(warning)}</li>
				{/each}
				{#each teamView?.warnings ?? [] as warning (warning)}
					<li class="lk-chip lk-chip--warning">{warning}</li>
				{/each}
				{#each illegalMoves as { member, move }, i (i)}
					<li class="lk-chip lk-chip--warning">
						{memberText(member)} can't learn {moveText(move.name)} in {gameLabel(team, teamView?.game ?? null)}
					</li>
				{/each}
				{#each illegalAbilities as { member, ability }, i (i)}
					<li class="lk-chip lk-chip--warning">
						{memberText(member)} can't have {formatItemName(ability)} in Gen {team.generation}
					</li>
				{/each}
				{#each illegalItems as { member, item }, i (i)}
					<li class="lk-chip lk-chip--warning">{itemWarning(member, item, team)}</li>
				{/each}
				{#each teamView?.failedMoves ?? [] as failed, i (i)}
					<li class="lk-chip lk-chip--warning">
						{moveText(failed.move)} ({roster[failed.slot] ? memberText(roster[failed.slot]) : failed.move}) not counted: couldn't load
					</li>
				{/each}
				{#if failedCount > 0}
					<li>
						<button type="button" class="lk-button retry-button" onclick={retry} disabled={retrying}>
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
						<div class="member-set">
						{#if showsAbility(team)}
							<!-- Written, or the species' only ability (muted); "Ability"
							when there is a choice and none is written. A picker needs
							the member's row, so before it loads only a written one
							opens it (to remove). -->
							{#if member.row || member.ability?.written}
								<button
									type="button"
									class="ability-chip"
									class:implied={member.ability !== null && !member.ability.written}
									class:empty={member.ability === null}
									class:illegal={member.ability?.illegal ?? false}
									aria-expanded={abilityPicker?.path === team.path && abilityPicker.slot === member.slot}
									title={abilityTitle(member, team)}
									aria-label={`Ability: ${abilityTitle(member, team)}`}
									onclick={() => toggleAbilityPicker(team, member)}
								>{member.ability ? formatItemName(member.ability.name) : "Ability"}</button>
							{/if}
						{/if}
						{#if showsItem(team)}
							<!-- Needs no row: the items table answers offline. -->
							<button
								type="button"
								class="item-chip"
								class:empty={member.item === null}
								class:illegal={member.item?.illegal != null}
								aria-expanded={itemPicker?.path === team.path && itemPicker.slot === member.slot}
								title={itemTitle(member, team)}
								aria-label={`Held item: ${itemTitle(member, team)}`}
								onclick={() => openItemPicker(team, member)}
							>{#if member.item?.known}<ItemImage
										name={member.item.known.name}
										size={16}
										reserve={false}
										load={loadItemImage}
									/>{/if}<span class="item-label">{member.item ? itemText(member.item) : "Item"}</span></button>
						{/if}
						<div class="move-slots" role="group" aria-label="Moves">
							{#each member.moves as move, i (i)}
								<button
									type="button"
									class="move-chip"
									class:pending={move.status !== "loaded"}
									class:illegal={move.illegal}
									style:--pkdx-move-colour={move.shown ? (TYPE_COLORS[move.shown.type] ?? null) : null}
									title={moveTitle(move, member, team)}
									aria-label={moveTitle(move, member, team)}
									onclick={(e) => openMoveMenu(e.currentTarget, team, member, move)}
								>{moveText(move.name)}</button>
							{/each}
							{#each emptySlots(member) as i (i)}
								{#if canPickMoves(team, member)}
									<button
										type="button"
										class="move-chip empty"
										title="Add a move"
										aria-label={`Add a move to ${memberText(member)}`}
										onclick={() => openPicker(team, member, null)}
									>+</button>
								{:else}
									<span class="move-chip empty" title="Empty move slot">+</span>
								{/if}
							{/each}
						</div>
						</div>
						{#if abilityPicker && abilityPicker.path === team.path && abilityPicker.slot === member.slot && team.generation !== null}
							<TeamAbilityPicker
								memberLabel={memberText(member)}
								generation={team.generation}
								options={member.abilityOptions}
								current={member.ability?.written ? member.ability.name : null}
								getDescription={loadAbilityDescription}
								onPick={(ability) => writeAbility(team, member, ability)}
								onRemove={() => writeAbility(team, member, null)}
								onClose={() => (abilityPicker = null)}
							/>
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
		{#if !phone}
			{@render movePicker(team)}
			{@render heldItemPicker(team)}
		{/if}
		{#if teamView?.analysis}
			{@render analysis(teamView.analysis)}
		{/if}
	</section>
{/snippet}

<div class="team-screen" class:phone bind:this={rootEl}>
	{#if phone}
		{#if openPath === null}
			{@render teamList()}
		{:else if open && picker}
			{@render movePicker(open.team)}
		{:else if open && itemPicker}
			{@render heldItemPicker(open.team)}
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

<!-- A member's move picker: under the roster when wide, the whole screen at
phone width. Keyed by what it picks for, so a new target opens fresh. -->
{#snippet movePicker(team: TeamNote)}
	{#if picker && pickerMember && team.generation !== null && teamView?.game}
		{#key `${picker.slot}:${picker.replacing}`}
			<div class="picker-slot" bind:this={pickerEl}>
				<TeamMovePicker
					memberLabel={memberText(pickerMember)}
					gameLabel={gameLabel(team, teamView.game)}
					game={teamView.game}
					generation={team.generation}
					learnset={pickerLearnset}
					{moveDetails}
					taken={[...pickerMember.moveNames, ...writingMoves]}
					replacing={picker.replacing}
					{useTypeIcons}
					{useCategoryIcons}
					sheet={phone}
					onPick={pickMove}
					onClose={() => (picker = null)}
				/>
			</div>
		{/key}
	{/if}
{/snippet}

<!-- A member's held-item picker: under the roster when wide, the whole
screen at phone width. Keyed by its member's slot, so a new target opens
fresh. -->
{#snippet heldItemPicker(team: TeamNote)}
	{#if itemPicker && itemPickerMember && team.generation !== null}
		{@const member = itemPickerMember}
		{#key itemPicker.slot}
			<div class="picker-slot" bind:this={itemPickerEl}>
				<TeamItemPicker
					memberLabel={memberText(member)}
					generation={team.generation}
					current={member.item?.known?.name ?? member.item?.name ?? null}
					sheet={phone}
					{loadItemImage}
					onPick={(item) => writeItem(team, member, item)}
					onRemove={() => writeItem(team, member, null)}
					onClose={() => (itemPicker = null)}
				/>
			</div>
		{/key}
	{/if}
{/snippet}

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

<!-- The Team analysis (CONTEXT.md). The defence table keeps one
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
		{#if result.coverage.length > 0}
		<!-- Damaging moves' types where a member has moves, its own types
		(STAB) where not. -->
		<table class="matchups coverage">
			<caption>Coverage</caption>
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
		{/if}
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
		/* The Info popovers' positioning root (provideScreenRoot). */
		position: relative;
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
		max-width: 100%;
	}
	/* A warning names a member and a move: long enough to need a second line
	on a phone rather than push the pane sideways. */
	.team-warnings .lk-chip {
		height: auto;
		white-space: normal;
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
	/* The ability chip and the move slots: one row under the name, wrapping
	on a narrow card (a phone's). */
	.member-set {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 4px;
		width: 100%;
	}
	/* button.ability-chip: Obsidian's button rules otherwise win the rest
	state (root CLAUDE.md, Styles). Shaped like a move chip, in the accent. */
	button.ability-chip {
		height: auto;
		min-height: 0;
		padding: 1px var(--lk-space-2);
		border: 1px solid var(--lk-accent);
		border-radius: 999px;
		background: color-mix(in srgb, var(--lk-accent) 15%, transparent);
		box-shadow: none;
		color: var(--lk-text);
		font-size: 0.8em;
		line-height: 1.5;
		cursor: pointer;
	}
	/* The species' only ability, not written: counted, but not a choice. */
	button.ability-chip.implied {
		border-style: dashed;
		background: transparent;
		color: var(--lk-text-muted);
	}
	button.ability-chip.empty {
		border: 1px dashed var(--lk-border-strong);
		background: transparent;
		color: var(--lk-text-muted);
	}
	/* The species can't have it in the team's generation: kept and counted,
	flagged as an illegal move is. */
	button.ability-chip.illegal {
		outline: 2px solid var(--lk-warning);
		outline-offset: 1px;
	}
	/* button.item-chip: as the ability chip, in the text colour rather than
	the accent, since an item isn't analysed. */
	/* Flex, for the item's image (ItemImage) before its name. */
	button.item-chip {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		height: auto;
		min-height: 0;
		padding: 1px var(--lk-space-2);
		border: 1px solid var(--lk-border-strong);
		border-radius: 999px;
		background: color-mix(in srgb, var(--lk-text) 8%, transparent);
		box-shadow: none;
		color: var(--lk-text);
		font-size: 0.8em;
		line-height: 1.5;
		cursor: pointer;
	}
	/* The image fills the space the left padding would: "Heavy-Duty Boots"
	overflowed a 390px leaf's 138px card column by 2px with the full padding.
	Only once the image shows: one that can't load (offline) leaves the chip
	as a text-only one, its zero-size probe taking no room. */
	button.item-chip:has(:global(.item-image)) {
		padding-left: var(--lk-space-1);
	}
	button.item-chip :global(.item-image) {
		margin-right: 3px;
	}
	/* A name longer than every item's today still never widens its card. */
	.item-label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button.item-chip.empty {
		border-style: dashed;
		background: transparent;
		color: var(--lk-text-muted);
	}
	/* Not a held item, or not yet in the team's generation: kept, flagged. */
	button.item-chip.illegal {
		outline: 2px solid var(--lk-warning);
		outline-offset: 1px;
	}
	/* A member's four move slots, wrapping onto a second line on a narrow
	card (a phone's). */
	.move-slots {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 4px;
	}
	/* button.move-chip: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). The chip takes its move's type colour in the
	team's game. */
	button.move-chip,
	.move-chip.empty {
		height: auto;
		min-height: 0;
		min-width: 2.5em;
		padding: 1px var(--lk-space-2);
		border: 1px solid var(--pkdx-move-colour, var(--lk-border-strong));
		border-radius: 999px;
		background: color-mix(in srgb, var(--pkdx-move-colour, transparent) 22%, transparent);
		box-shadow: none;
		color: var(--lk-text);
		font-size: 0.8em;
		line-height: 1.5;
		text-align: center;
		cursor: pointer;
	}
	button.move-chip:hover {
		background: color-mix(in srgb, var(--pkdx-move-colour, var(--lk-text)) 35%, transparent);
	}
	/* Loading or couldn't load: not counted. */
	button.move-chip.pending {
		border-style: dashed;
		opacity: 0.55;
	}
	/* Can't be learnt in the team's game: kept and counted, flagged. */
	button.move-chip.illegal {
		outline: 2px solid var(--lk-warning);
		outline-offset: 1px;
	}
	.move-chip.empty {
		border-style: dashed;
		color: var(--lk-text-muted);
		cursor: default;
	}
	/* "+" opens the move picker where moves can be picked. */
	button.move-chip.empty {
		cursor: pointer;
	}
	.picker-slot {
		width: 100%;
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
