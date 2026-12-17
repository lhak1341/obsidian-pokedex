<script lang="ts">
	import { Menu, Notice } from "obsidian";
	import { onMount, tick, untrack } from "svelte";
	import { SvelteMap, SvelteSet } from "svelte/reactivity";
	import { FIRST_CATEGORY_GEN, GENERATIONS } from "../../data/constants";
	import { abilityName } from "../../data/abilityNames";
	import { HELD_ITEMS_FROM_GEN } from "../../data/holdableItems";
	import { moveKey, moveName, type MoveName } from "../../data/moveNames";
	import type { EvolutionNode, MoveDetail, MoveEntry, PokedexTableRow } from "../../data/types";
	import { evolutionStrip, preEvolutions, type EvolutionStrip, type StripStage } from "../../utils/evolutionStrip";
	import { formatItemName, formatPokemonDisplayName, pokemonNameText } from "../../utils/pokemonDisplay";
	import { ABILITIES_FROM_GEN, describeTeamWarning, labelTeams, MOVE_SLOTS, type RemovedMember, type TeamNote, teamGames } from "../../utils/teamNote";
	import type { PreEvolutionLearnset } from "../../utils/movePicker";
	import { analyseTeam, type MemberItem, type MemberMove, type TeamAnalysis, type TeamMemberState } from "../../utils/teamAnalysis";
	import type { Suggestion } from "../../utils/teamInsights";
	import { shownTeamTab, type TeamTab, teamTabs } from "../../utils/teamTabs";
	import { indexRowsByPokemonName, pickerRowEnd, teamRoster } from "../../utils/teamRoster";
	import { resolveDatedStats } from "../../utils/stats";
	import { teamScreenOutcome } from "../DetailNavigationState";
	import { provideScreenRoot, windowOf } from "../domPosition";
	import type { TeamSource } from "../VaultTeams";
	import { getScroller, watchSize } from "../viewportWatch";
	import CategoryBadge from "./CategoryBadge.svelte";
	import Icon from "./Icon.svelte";
	import TypeBadge from "./TypeBadge.svelte";
	import TeamAbilityPicker from "./TeamAbilityPicker.svelte";
	import TeamAnalysisPanels from "./TeamAnalysisPanels.svelte";
	import TeamEvolutionStrip from "./TeamEvolutionStrip.svelte";
	import ItemImage from "./ItemImage.svelte";
	import TeamItemPicker from "./TeamItemPicker.svelte";
	import TeamMemberStats from "./TeamMemberStats.svelte";
	import TeamMemberWell from "./TeamMemberWell.svelte";
	import TeamMovePicker from "./TeamMovePicker.svelte";
	import TeamQuickAdd from "./TeamQuickAdd.svelte";
	import TeamTitle from "./TeamTitle.svelte";

	// The Team list and one open Team (CONTEXT.md). Each is a View history
	// entry (PokedexApp turns the callbacks into records). A wide pane shows the
	// list beside the open team; a phone shows them as separate screens.
	// Nothing here reads Active Gen: a team's typing and type chart are its own
	// generation's (utils/teamAnalysis.ts).
	let {
		teams, rows, loadEvolutionChain, loadLearnset, loadMoveDetail, loadMoveDetails, loadAbilityDescription, loadItemImage, imagePathOf, enabledGenerations, loading, retrying, onRetry, onOpenSettings, useTypeIcons,
		useCategoryIcons, phone, openPath,
		onOpenTeam, onCreateTeam, onBackToTeams, onBackToTable,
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
		// A sprite URL's cache path (the repository's imagePathOf), what its
		// measured box is remembered by.
		imagePathOf: (uri: string) => string | null;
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
		// Makes an empty team and resolves its note's path (PokedexApp, which
		// knows the Active Gen it starts at).
		onCreateTeam: () => Promise<string>;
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
	// Each learnset by pokemon id, once loaded: members' and their
	// pre-evolutions' (a pre-evolution's moves are the member's too, CONTEXT.md
	// "Pre-evolution move"). A failed load stays missing, and nothing of that
	// member's is flagged.
	const learnsets = new SvelteMap<number, MoveEntry[]>();
	// Only read untracked (the effects below), so being reactive costs nothing.
	const askedLearnsets = new SvelteSet<number>();
	// Learnsets that couldn't load: the move picker says so, and asks again
	// when it next opens. Nothing else retries them.
	const failedLearnsets = new SvelteSet<number>();
	function requestLearnset(id: number) {
		if (askedLearnsets.has(id)) return;
		askedLearnsets.add(id);
		failedLearnsets.delete(id);
		void loadLearnset(id).then((learnset) => {
			if (learnset) learnsets.set(id, learnset);
			else failedLearnsets.add(id);
		});
	}
	// A member's pre-evolutions, first stage first, from its evolution line;
	// null until the line loads (or when it failed: Retry asks again).
	function preEvolutionsOf(row: PokedexTableRow): { id: number; name: string; formLabel: string | null }[] | null {
		const chain = chains.get(row.id);
		return chain ? (preEvolutions(chain, row.id) ?? []) : null;
	}
	// The roster before any learnset is read (rows and names only), so the
	// learnsets below don't depend on the analysis they feed.
	const roster0 = $derived(open ? teamRoster(open.team, rowsByName) : []);
	// What the analysis judges legality by: a member's learnset only once its
	// pre-evolutions' have loaded too, so nothing is flagged that one of them
	// learns.
	const lineLearnsets = $derived.by(() => {
		const lines = roster0.flatMap((m) => {
			const row = m.row;
			const learnset = row && learnsets.get(row.id);
			const pre = row && preEvolutionsOf(row)?.map((stage) => learnsets.get(stage.id));
			if (!row || !learnset || !pre) return [];
			const earlier = pre.filter((l): l is MoveEntry[] => l !== undefined);
			return earlier.length === pre.length ? [{ name: row.pokemonName, learnset, earlier }] : [];
		});
		return {
			own: new Map(lines.map((line) => [line.name, line.learnset])),
			earlier: new Map(lines.map((line) => [line.name, line.earlier])),
		};
	});
	const teamView = $derived(
		open
			? analyseTeam(open.team, {
					rows: rowsByName,
					enabledGenerations,
					moveDetails,
					learnsets: lineLearnsets.own,
					preEvolutionLearnsets: lineLearnsets.earlier,
				})
			: null,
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
		// By the matched PokeAPI name, so "Thunder Bolt" loads as thunderbolt. An
		// unknown move is never asked for, so it never fails or joins Retry.
		const wanted = roster.flatMap((m) => m.moves.flatMap((move) => (move.status === "unknown" ? [] : [move.key])));
		// A member's line's learnsets, its pre-evolutions' once its line loads.
		const lineIds = roster.flatMap((m) =>
			m.row && m.moveNames.length > 0 ? [m.row.id, ...(preEvolutionsOf(m.row) ?? []).map((stage) => stage.id)] : [],
		);
		untrack(() => {
			for (const name of wanted) {
				if (moveDetails.has(name) || pendingMoves.has(name)) continue;
				requestMove(name);
			}
			for (const id of lineIds) requestLearnset(id);
		});
	});
	// Members whose fetch failed, moves whose details failed and evolution
	// lines that failed: one Retry for all of them in the warnings row, like
	// browse's banner, not one per card. It retries every missing browse row,
	// these members among them, and asks again for every failed move and line.
	const failedMembers = $derived(loading ? 0 : roster.filter((m) => m.uncounted === "not-loaded").length);
	const failedMoveNames = $derived([...new Set((teamView?.failedMoves ?? []).map((f) => f.move))]);
	// Hand-written moves the table doesn't know: kept, not counted, each named
	// in the warnings row with its "Did you mean" fix when one is close.
	const unknownMoves = $derived(
		(teamView?.unknownMoves ?? []).flatMap((unknown) => {
			const member = roster[unknown.slot];
			return member ? [{ member, ...unknown }] : [];
		}),
	);
	// Hand-written moves the member can't learn in the team's game: kept,
	// counted, and each named in the warnings row (a title has no hover on a
	// phone).
	const illegalMoves = $derived(roster.flatMap((m) => m.moves.filter((move) => move.illegal).map((move) => ({ member: m, move }))));
	// Hand-written abilities the table doesn't know: kept, not counted, each
	// named in the warnings row with its "Did you mean" fix when one is close.
	const unknownAbilities = $derived(
		(teamView?.unknownAbilities ?? []).flatMap((unknown) => {
			const member = roster[unknown.slot];
			return member ? [{ member, ...unknown }] : [];
		}),
	);
	// Hand-written abilities the species can't have in the team's generation:
	// kept, counted, and named in the warnings row the same way.
	const illegalAbilities = $derived(roster.flatMap((m) => (m.ability?.illegal ? [{ member: m, ability: m.ability.label }] : [])));
	// Hand-written items that aren't held items, or not yet in the team's
	// generation: kept, and named in the warnings row the same way.
	const illegalItems = $derived(roster.flatMap((m) => (m.item?.illegal ? [{ member: m, item: m.item }] : [])));

	function retry() {
		if (failedMembers > 0) onRetry();
		for (const name of failedMoveNames) {
			moveDetails.delete(name);
			requestMove(name);
		}
		for (const { id } of failedLines) requestChain(id);
	}

	// "New team": an empty team, opened with its name selected. Re-read at once:
	// the list's own re-read is debounced, and the screen would be blank until it.
	let creating = $state(false);
	// The team just made, until its name field is first left.
	let naming = $state<string | null>(null);
	function newTeam() {
		if (creating) return;
		creating = true;
		onCreateTeam()
			.then(
				(path) => {
					teamNotes = teams.list();
					naming = path;
					onOpenTeam(path);
				},
				(error: unknown) => {
					new Notice(`Couldn't create a team: ${error instanceof Error ? error.message : String(error)}`);
				},
			)
			.finally(() => (creating = false));
	}

	const uid = $props.id();
	// The team whose Delete is asking to be confirmed. A team opened after
	// it asks afresh.
	let deleting = $state<string | null>(null);
	$effect(() => {
		if (deleting !== null && deleting !== openPath) deleting = null;
	});
	function deleteTeam(team: TeamNote) {
		deleting = null;
		teams.deleteTeam(team.path).then(
			() => {
				teamNotes = teams.list();
				onBackToTeams();
			},
			(error: unknown) => {
				new Notice(`Couldn't delete ${team.name}: ${error instanceof Error ? error.message : String(error)}`);
			},
		);
	}

	async function renameTeam(team: TeamNote, name: string) {
		naming = null;
		await teams.renameTeam(team.path, name);
		teamNotes = teams.list();
	}

	let quickAdd = $state<{ focus: () => void }>();
	// After a tick: a rename has just remounted what is on screen.
	function focusQuickAdd() {
		naming = null;
		void tick().then(() => quickAdd?.focus());
	}

	// The note as it was drawn when a member was taken off it. Until the re-read
	// hands a fresh one, every card's slot is stale and Remove is off: a second
	// tap would otherwise take the same Pokémon's next copy too.
	let removingFrom = $state.raw<TeamNote | null>(null);
	function removeMember(team: TeamNote, member: TeamMemberState) {
		removingFrom = team;
		picker = null;
		itemPicker = null;
		abilityPicker = null;
		const name = memberText(member);
		teams.removeMember(team.path, member.slot, member.name).then(
			(removed) => noticeRemoved(team, name, removed),
			(error: unknown) => {
				removingFrom = null;
				new Notice(`Couldn't remove ${name}: ${error instanceof Error ? error.message : String(error)}`);
			},
		);
	}

	// Removing is one tap and takes the member's moves, ability and item with
	// it, so it is undone rather than confirmed.
	const UNDO_NOTICE_MS = 8000;
	function noticeRemoved(team: TeamNote, name: string, removed: RemovedMember) {
		noticeWithUndo(`Removed ${name} from ${team.name}. `, name, () => teams.restoreMember(team.path, removed));
	}

	// `name` is the member the Undo puts back.
	function noticeWithUndo(text: string, name: string, undo: () => Promise<void>) {
		const content = createFragment((fragment) => {
			fragment.createSpan({ text });
			fragment.createEl("button", { text: "Undo" }, (button) => {
				button.addEventListener("click", () => {
					undo().catch((error: unknown) => {
						new Notice(`Couldn't put ${name} back: ${error instanceof Error ? error.message : String(error)}`);
					});
				}, { once: true });
			});
		});
		new Notice(content, UNDO_NOTICE_MS);
	}

	// A suggested change (utils/teamInsights.ts): a newcomer joins, or takes a
	// member's place without its moves, so a swap is undone as a removal is.
	// Resolves whether it was written.
	async function applySuggestion(team: TeamNote, { row, replaces }: Suggestion): Promise<boolean> {
		const name = pokemonNameText(row);
		const old = replaces === null ? null : roster[replaces];
		picker = null;
		itemPicker = null;
		abilityPicker = null;
		try {
			if (!old) {
				await teams.addMember(team.path, row.pokemonName);
				return true;
			}
			const oldName = memberText(old);
			const removed = await teams.swapMember(team.path, old.slot, old.name, row.pokemonName);
			noticeWithUndo(`${name} took ${oldName}'s place in ${team.name}. `, oldName, () => teams.unswapMember(team.path, removed, row.pokemonName));
			return true;
		} catch (error) {
			new Notice(`Couldn't add ${name}: ${error instanceof Error ? error.message : String(error)}`);
			return false;
		}
	}

	// View state, not saved: kept from one team to the next, to compare them.
	let pickedTab = $state<TeamTab>("team");
	const shownTab = $derived(shownTeamTab(pickedTab, phone));
	// The generations Suggestions are narrowed to, [] for any; kept the same way.
	let suggestFrom = $state.raw<readonly number[]>([]);
	let tabsEl = $state<HTMLElement>();
	let tabBodyEl = $state<HTMLElement>();
	let tabRoom = $state<string>();

	// A shorter tab would shrink the page, and the scroller's clamp would move
	// the tabs from under the pointer (src/view/CLAUDE.md). So the next tab keeps
	// room down to the scroller's bottom edge, less what lies under it, measured
	// before the swap. On a phone scrolled past the tabs' own place (they stick),
	// the next tab starts at its top, not as far down as the last was read.
	async function pickTab(tab: TeamTab) {
		const scroller = scrollerOf();
		let stuck = false;
		if (scroller && tabBodyEl && tabsEl) {
			stuck = phone && tabBodyEl.getBoundingClientRect().top < tabsEl.getBoundingClientRect().bottom;
			const view = scroller.getBoundingClientRect();
			const body = tabBodyEl.getBoundingClientRect();
			const under = scroller.scrollHeight - scroller.scrollTop - (body.bottom - view.top);
			const room = Math.min(scroller.clientHeight, view.bottom - body.top) - under;
			tabRoom = `${Math.max(0, Math.ceil(room))}px`;
		}
		pickedTab = tab;
		if (!stuck) return;
		await tick();
		if (scroller && tabBodyEl && tabsEl) scroller.scrollTop += tabBodyEl.getBoundingClientRect().top - tabsEl.getBoundingClientRect().bottom;
	}

	// A party is six: the places still free, drawn after the members. On a
	// phone, in one column, only the one to tap.
	const TEAM_PLACES = 6;
	const freePlaces = $derived(phone ? Math.min(1, TEAM_PLACES - roster.length) : TEAM_PLACES - roster.length);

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

	// A picked move's PokeAPI name as its English name, for a Notice.
	const moveText = (name: string) => moveName(name)?.label ?? formatItemName(name);

	// "+" for each slot past the member's moves, up to four; none where moves
	// can't be picked (Gens 1-2, or before the member's row loads).
	function emptySlots(team: TeamNote, member: TeamMemberState): number[] {
		if (!canPickMoves(team, member)) return [];
		return Array.from({ length: Math.max(0, MOVE_SLOTS - member.moves.length) }, (_, i) => i);
	}

	// A move has a category of its own from Gen 4; before, its type decided it
	// (CONTEXT.md "Move category"), so no badge, as in the move table.
	function showsCategory(team: TeamNote): boolean {
		return team.generation !== null && team.generation >= FIRST_CATEGORY_GEN;
	}

	function moveTitle(move: MemberMove, member: TeamMemberState, team: TeamNote): string {
		const name = move.label;
		if (move.status === "unknown") return `${unknownMoveText(member, move.label)} · not counted`;
		if (move.status === "failed") return `${name} · couldn't load, not counted`;
		if (move.status === "loading") return `${name} · loading`;
		const category = move.shown && (showsCategory(team) || move.shown.category === "status") ? `, ${move.shown.category}` : "";
		const type = move.shown ? ` · ${move.shown.type}${category}` : "";
		return move.illegal ? `${name}${type} · ${memberText(member)} can't learn it in ${gameLabel(team, teamView?.game ?? null)}` : `${name}${type}`;
	}

	// A filled slot's menu, under the chip; on a phone Obsidian's bottom sheet.
	function openMoveMenu(anchor: HTMLElement, team: TeamNote, member: TeamMemberState, move: MemberMove) {
		const menu = new Menu();
		if (canPickMoves(team, member)) {
			menu.addItem((item) =>
				item
					.setTitle(`Replace ${move.label}`)
					.setIcon("replace")
					.onClick(() => openPicker(team, member, move.name)),
			);
		}
		menu.addItem((item) =>
			item
				.setTitle(`Remove ${move.label}`)
				.setIcon("trash-2")
				.onClick(() => {
					teams.removeMove(team.path, member.slot, member.name, move.name).catch((error: unknown) => {
						new Notice(`Couldn't remove ${move.label}: ${error instanceof Error ? error.message : String(error)}`);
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
		const name = ability.label;
		if (ability.unknown) return `${unknownAbilityText(member, name)} · not counted`;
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
			const what = ability === null ? "remove the ability" : `set ${abilityName(ability)?.label ?? formatItemName(ability)}`;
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
	// entry. Under its member's row when wide and the whole screen on a phone, as the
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
		return learnsets.get(row.id) ?? (failedLearnsets.has(row.id) ? null : undefined);
	});
	// Its pre-evolutions' learnsets, each once it loads: the picker's "As
	// Staryu" sections. One that failed is left out (asked again next open).
	const pickerPreEvolutions = $derived.by((): PreEvolutionLearnset[] => {
		const row = pickerMember?.row;
		if (!row) return [];
		return (preEvolutionsOf(row) ?? []).flatMap((stage) => {
			const learnset = learnsets.get(stage.id);
			return learnset ? [{ id: stage.id, label: pokemonNameText(rowsById.get(stage.id) ?? stage), learnset }] : [];
		});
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
		for (const id of [row.id, ...(preEvolutionsOf(row) ?? []).map((stage) => stage.id)]) {
			if (failedLearnsets.has(id)) askedLearnsets.delete(id);
			requestLearnset(id);
		}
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
		const lists = [learnset, ...pickerPreEvolutions.map((pre) => pre.learnset)];
		const names = [...new Set(lists.flat().filter((m) => m.versionGroup === game).map((m) => m.name))];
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
	// Wide, a picker opens under its member's row of cards (pickerRowEnd), the
	// card outlined and a notch on the picker under it: opened under the whole
	// roster, a first-row member's picker sat below the second row.
	let rosterEl = $state<HTMLElement>();
	let rosterColumns = $state(1);
	$effect(() => {
		const el = rosterEl;
		if (!el) return;
		return watchSize(el, () => windowOf(el).getComputedStyle(el).gridTemplateColumns.split(" ").length, (n) => (rosterColumns = n));
	});
	// Where a card draws its stats without growing: beside its ability and item,
	// stacked; on a one-column phone, where those two share a row already, at the
	// right of its wide head.
	const statsInHead = $derived(phone && rosterColumns === 1);
	const pickingSlot = $derived(phone ? null : picker && pickerMember ? picker.slot : itemPicker && itemPickerMember ? itemPicker.slot : null);
	const pickerAfter = $derived(
		pickingSlot === null ? null : pickerRowEnd(pickingSlot, rosterColumns, roster.length + Math.max(0, freePlaces)),
	);
	// Brought into view as it opens.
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
	// while the screen is open (again from Retry): null while loading and when
	// it failed, both drawn as no strip. A Pokémon with no line still has a
	// chain, so the loader's null is always a failure. Untracked, so the effect
	// follows the roster only.
	const chains = new SvelteMap<number, EvolutionNode | null>();
	const failedChains = new SvelteSet<number>();
	function requestChain(id: number) {
		failedChains.delete(id);
		chains.set(id, null);
		void loadEvolutionChain(id).then((chain) => {
			chains.set(id, chain);
			if (chain === null) failedChains.add(id);
		});
	}
	// One "couldn't load" line per failed line, named by its first member on
	// the roster (a duplicate shares its chain).
	const failedLines = $derived(
		[...failedChains].flatMap((id) => {
			const member = roster.find((m) => m.row?.id === id);
			return member ? [{ id, member }] : [];
		}),
	);
	// What Retry asks for again (see failedMembers).
	const failedCount = $derived(failedMembers + failedMoveNames.length + failedLines.length);
	const rowsById = $derived(new Map(rows.map((row) => [row.id, row])));
	$effect(() => {
		const ids = roster.flatMap((member) => (member.row ? [member.row.id] : []));
		untrack(() => {
			for (const id of ids) {
				if (!chains.has(id)) requestChain(id);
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

	function unknownMoveText(member: TeamMemberState, label: string): string {
		return `${memberText(member)}'s move ${label} isn't a move`;
	}

	// "Did you mean Thunderbolt?": the move menu's Replace, writing the PokeAPI
	// name into that one entry.
	function acceptMoveSuggestion(team: TeamNote, member: TeamMemberState, unknown: { move: string; label: string }, suggestion: MoveName) {
		teams.replaceMove(team.path, member.slot, member.name, unknown.move, suggestion.name).catch((error: unknown) => {
			new Notice(`Couldn't change ${unknown.label}: ${error instanceof Error ? error.message : String(error)}`);
		});
	}

	function unknownAbilityText(member: TeamMemberState, label: string): string {
		return `${memberText(member)}'s ability ${label} isn't an ability`;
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

	// The list row's sprites, one per place, null for a free place or a sprite
	// not there.
	function sprites(team: TeamNote): (string | null)[] {
		const drawn = team.members.map((member) => rowsByName.get(member.name)?.spriteDataUri ?? null);
		return [...drawn, ...Array.from({ length: Math.max(0, TEAM_PLACES - drawn.length) }, () => null)];
	}
</script>

{#snippet newTeamButton(primary: boolean)}
	<button type="button" class="lk-button new-team" class:lk-button--primary={primary} disabled={creating} onclick={newTeam}>
		<Icon name="plus" size={14} strokeWidth={2.25} />New team
	</button>
{/snippet}

{#snippet noTeams()}
	<div class="lk-empty-state">
		<p class="lk-empty-state__title">No teams yet</p>
		<p class="lk-empty-state__description">
			Start one here, or from a Pokémon's menu in the list. Each team is saved as a note in your vault.
		</p>
		<div class="lk-empty-state__action">{@render newTeamButton(true)}</div>
	</div>
{/snippet}

{#snippet teamList()}
	<nav class="team-list" aria-label="Teams">
		<div class="team-list-header">
			<button type="button" class="back-button" onclick={onBackToTable}>&larr; Back to list</button>
			<div class="team-list-title">
				<h2>Teams</h2>
				{#if listed.length > 0}{@render newTeamButton(false)}{/if}
			</div>
		</div>
		{#if listed.length === 0}
			{#if phone}{@render noTeams()}{/if}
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
										<span class="mini-sprite empty"><i></i></span>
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
			{#key team.path}
				<TeamTitle
					name={team.name}
					naming={naming === team.path}
					onRename={(name) => renameTeam(team, name)}
					onEnter={focusQuickAdd}
				/>
			{/key}
			{#if label !== team.name}<span class="team-folder">in {team.folder}</span>{/if}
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
			<div class="team-add">
				<TeamQuickAdd bind:this={quickAdd} {rows} generation={team.generation} onAdd={(row) => addMember(team, row)} />
			</div>
			<!-- Delete asks first, in place: the note goes as Obsidian deletes
			any file (the "Deleted files" setting: trash or for good). -->
			{#if deleting === team.path}
				<span class="delete-confirm" role="group" aria-labelledby={`${uid}-delete`}>
					<span class="delete-question" id={`${uid}-delete`}>Delete {team.name} and its note?</span>
					<button type="button" class="lk-button lk-button--danger" onclick={() => deleteTeam(team)}>Delete</button>
					<button type="button" class="lk-button" onclick={() => (deleting = null)}>Cancel</button>
				</span>
			{:else}
				<button type="button" class="lk-button lk-button--ghost delete-team" onclick={() => (deleting = team.path)}>
					<Icon name="trash-2" size={14} strokeWidth={2} />Delete team
				</button>
			{/if}
		</header>
		{#if team.warnings.length > 0 || (teamView?.warnings.length ?? 0) > 0 || failedCount > 0 || unknownMoves.length > 0 || illegalMoves.length > 0 || unknownAbilities.length > 0 || illegalAbilities.length > 0 || illegalItems.length > 0}
			<ul class="team-warnings">
				{#each team.warnings as warning, i (i)}
					<li class="lk-chip lk-chip--warning">{describeTeamWarning(warning)}</li>
				{/each}
				{#each teamView?.warnings ?? [] as warning (warning)}
					<li class="lk-chip lk-chip--warning">{warning}</li>
				{/each}
				<!-- Each kind's unknown lines just before its can't-learn lines;
				couldn't-load lines and Retry last. -->
				{#each unknownMoves as unknown, i (i)}
					{@const { member, suggestion } = unknown}
					<li class="lk-chip lk-chip--warning">
						{unknownMoveText(member, unknown.label)}
						{#if suggestion}
							<button type="button" class="lk-button suggestion" onclick={() => acceptMoveSuggestion(team, member, unknown, suggestion)}>
								Did you mean {suggestion.label}?
							</button>
						{/if}
					</li>
				{/each}
				{#each illegalMoves as { member, move }, i (i)}
					<li class="lk-chip lk-chip--warning">
						{memberText(member)} can't learn {move.label} in {gameLabel(team, teamView?.game ?? null)}
					</li>
				{/each}
				{#each unknownAbilities as unknown, i (i)}
					{@const { member, suggestion } = unknown}
					<li class="lk-chip lk-chip--warning">
						{unknownAbilityText(member, unknown.label)}
						{#if suggestion}
							<button type="button" class="lk-button suggestion" onclick={() => writeAbility(team, member, suggestion.name)}>
								Did you mean {suggestion.label}?
							</button>
						{/if}
					</li>
				{/each}
				{#each illegalAbilities as { member, ability }, i (i)}
					<li class="lk-chip lk-chip--warning">
						{memberText(member)} can't have {ability} in Gen {team.generation}
					</li>
				{/each}
				{#each illegalItems as { member, item }, i (i)}
					<li class="lk-chip lk-chip--warning">{itemWarning(member, item, team)}</li>
				{/each}
				{#each teamView?.failedMoves ?? [] as failed, i (i)}
					<li class="lk-chip lk-chip--warning">
						{failed.label} ({roster[failed.slot] ? memberText(roster[failed.slot]) : failed.label}) not counted: couldn't load
					</li>
				{/each}
				{#each failedLines as { id, member } (id)}
					<li class="lk-chip lk-chip--warning">{memberText(member)}'s evolution line couldn't load</li>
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
		{#if phone && teamView?.analysis}
			{@render tabBar()}
			<div class="team-tab-body" bind:this={tabBodyEl} style:min-height={tabRoom}>
				{#if shownTab === "team"}
					{@render headlines(teamView.analysis)}
					{@render rosterCards(team)}
					{@render panels(team, teamView.analysis, "suggestions")}
				{:else}
					{@render panels(team, teamView.analysis, shownTab)}
				{/if}
			</div>
		{:else}
			{@render rosterCards(team)}
			{#if teamView?.analysis}
				{@render headlines(teamView.analysis)}
				{@render tabBar()}
				<div class="team-tab-body" bind:this={tabBodyEl} style:min-height={tabRoom}>
					{@render panels(team, teamView.analysis, shownTab)}
				</div>
			{/if}
		{/if}
	</section>
{/snippet}

{#snippet tabBar()}
	<div class="team-tabs-bar" bind:this={tabsEl}>
		<div class="team-tabs" role="group">
			{#each teamTabs(phone) as tab (tab.key)}
				<button
					type="button"
					class="team-tab"
					class:active={tab.key === shownTab}
					aria-pressed={tab.key === shownTab}
					onclick={() => pickTab(tab.key)}
				>{tab.label}</button>
			{/each}
		</div>
	</div>
{/snippet}

<!-- The Team analysis's findings in short, beside the cards whatever the tab. -->
{#snippet headlines(result: TeamAnalysis)}
	<ul class="headlines">
		{#each result.headlines as line (line)}
			<li>{line}</li>
		{/each}
	</ul>
{/snippet}

{#snippet panels(team: TeamNote, result: TeamAnalysis, tab: TeamTab)}
	{#if team.generation !== null && tab !== "team"}
		<TeamAnalysisPanels
			{tab}
			members={roster}
			{result}
			generation={team.generation}
			{rows}
			{loading}
			places={TEAM_PLACES}
			{phone}
			{useTypeIcons}
			labelOf={memberText}
			{suggestFrom}
			onSuggestFrom={(generations) => (suggestFrom = generations)}
			onApply={(suggestion) => applySuggestion(team, suggestion)}
		/>
	{/if}
{/snippet}

{#snippet rosterCards(team: TeamNote)}
			<ol class="roster" bind:this={rosterEl}>
				{#each roster as member (member.slot)}
					{@const stats = member.row && team.generation !== null ? resolveDatedStats(member.row.statsAllGens, team.generation) : null}
					<li
						class="member-card"
						class:picking={pickingSlot === member.slot}
						class:uncounted={member.uncounted !== null && member.uncounted !== "unknown"}
						class:unknown={member.uncounted === "unknown"}
					>
						<div class="member-head">
							<TeamMemberWell
								uri={member.row?.spriteDataUri ?? null}
								cachePath={member.row?.spriteDataUri ? imagePathOf(member.row.spriteDataUri) : null}
								types={member.types}
							/>
							<div class="member-id">
								<span class="member-name">{memberLabel(member)}</span>
								{#if member.types}
									<span class="member-types">
										{#each member.types as type (type)}
											<TypeBadge {type} useIcon={useTypeIcons} compact />
										{/each}
									</span>
								{/if}
								{#if member.row}
									{@const strip = stripOf(member, team)}
									{#if strip}
										{@render evolutionStripView(team, member, strip)}
									{/if}
								{/if}
							</div>
							{#if stats && statsInHead}<div class="head-stats"><TeamMemberStats {stats} /></div>{/if}
							<button
								type="button"
								class="member-remove"
								title="Remove from team"
								aria-label={`Remove ${memberText(member)} from the team`}
								disabled={removingFrom === team}
								onclick={() => removeMember(team, member)}
							>
								<Icon name="x" size={14} strokeWidth={2.25} />
							</button>
						</div>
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
						<div class="member-set-box">
						<div class="member-set">
						{#if showsAbility(team) || showsItem(team) || (stats && !statsInHead)}
						<div class="member-top" class:with-stats={!statsInHead}>
						{#if showsAbility(team)}
							<!-- Written, or the species' only ability (muted); "Choose"
							when there is a choice and none is written. A picker needs
							the member's row, so before it loads only a written one
							opens it (to remove). -->
							{#if member.row || member.ability?.written}
								<button
									type="button"
									class="set-cell ability-cell"
									class:implied={member.ability !== null && !member.ability.written}
									class:empty={member.ability === null}
									class:illegal={(member.ability?.illegal ?? false) || (member.ability?.unknown ?? false)}
									aria-expanded={abilityPicker?.path === team.path && abilityPicker.slot === member.slot}
									title={abilityTitle(member, team)}
									aria-label={`Ability: ${abilityTitle(member, team)}`}
									onclick={() => toggleAbilityPicker(team, member)}
								><span class="cell-label">Ability</span><span class="cell-value">{member.ability ? member.ability.label : "Choose"}</span></button>
							{/if}
						{/if}
						{#if showsItem(team) && (member.item || member.uncounted !== "unknown")}
							<!-- Needs no row: the items table answers offline. A misspelt
							name is fixed first, so it is offered nothing to hold. -->
							<button
								type="button"
								class="set-cell item-cell"
								class:empty={member.item === null}
								class:illegal={member.item?.illegal != null}
								aria-expanded={itemPicker?.path === team.path && itemPicker.slot === member.slot}
								title={itemTitle(member, team)}
								aria-label={`Held item: ${itemTitle(member, team)}`}
								onclick={() => openItemPicker(team, member)}
							><span class="cell-label">Item</span>{#if member.item?.known}<ItemImage
										name={member.item.known.name}
										size={16}
										reserve={false}
										load={loadItemImage}
									/>{/if}<span class="cell-value">{member.item ? itemText(member.item) : "Choose"}</span></button>
						{/if}
						{#if stats && !statsInHead}<div class="set-stats"><TeamMemberStats {stats} /></div>{/if}
						</div>
						{/if}
						<div class="move-slots" role="group" aria-label="Moves">
							{#each member.moves as move, i (i)}
								<button
									type="button"
									class="set-cell move-cell"
									class:pending={move.status === "loading" || move.status === "failed"}
									class:illegal={move.illegal || move.status === "unknown"}
									title={moveTitle(move, member, team)}
									aria-label={moveTitle(move, member, team)}
									onclick={(e) => openMoveMenu(e.currentTarget, team, member, move)}
								><!-- One line: the type in its own solid colour (as a tint of
									the button, Electric, Rock and Ground read as one olive),
									the name, the category. Both are icons whatever the
									settings say, since text badges leave no room for the
									name; the button's title spells them out. -->
									{#if move.shown}<TypeBadge type={move.shown.type} useIcon compact />{/if}
									<span class="cell-value">{move.label}</span>
									{#if move.shown && showsCategory(team)}<CategoryBadge category={move.shown.category} useIcon compact />{/if}
								</button>
							{/each}
							{#each emptySlots(team, member) as i (i)}
								<button
									type="button"
									class="set-cell move-cell empty"
									title="Add a move"
									aria-label={`Add a move to ${memberText(member)}`}
									onclick={() => openPicker(team, member, null)}
								><Icon name="plus" size={12} strokeWidth={2.25} /></button>
							{/each}
						</div>
						</div>
						</div>
						{#if abilityPicker && abilityPicker.path === team.path && abilityPicker.slot === member.slot && team.generation !== null}
							<TeamAbilityPicker
								memberLabel={memberText(member)}
								generation={team.generation}
								options={member.abilityOptions}
								current={member.ability?.written ? member.ability.key : null}
								getDescription={loadAbilityDescription}
								onPick={(ability) => writeAbility(team, member, ability)}
								onRemove={() => writeAbility(team, member, null)}
								onClose={() => (abilityPicker = null)}
							/>
						{/if}
					</li>
					{#if pickerAfter === member.slot}{@render pickerRow(team)}{/if}
				{/each}
				{#each Array.from({ length: Math.max(0, freePlaces) }, (_, i) => i) as i (i)}
					<li class="free-place">
						{#if i === 0}
							<button type="button" class="free-place-add" onclick={focusQuickAdd}>
								<Icon name="plus" size={16} strokeWidth={2} />Add a Pokémon
							</button>
						{/if}
					</li>
					{#if pickerAfter === roster.length + i}{@render pickerRow(team)}{/if}
				{/each}
			</ol>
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
		{#if openPath === null && listed.length === 0}
			{@render noTeams()}
		{:else if openPath === null}
			<div class="lk-empty-state">
				<p class="lk-empty-state__description">Choose a team, or start a new one.</p>
			</div>
		{:else if open}
			{@render openTeam(open.team, open.label)}
		{:else}
			{@render missingTeam()}
		{/if}
	{/if}
</div>

<!-- The row a wide picker opens in, under its member's row of cards: the
notch points at the member's column. The notch's track is the only positioned
box here, and holds no Info popover (src/view/CLAUDE.md). -->
{#snippet pickerRow(team: TeamNote)}
	<li class="picker-row" style:--pkdx-picker-col={(pickingSlot ?? 0) % rosterColumns} style:--pkdx-roster-columns={rosterColumns}>
		<div class="picker-notch-track" aria-hidden="true"><span class="picker-notch"></span></div>
		{@render movePicker(team)}
		{@render heldItemPicker(team)}
	</li>
{/snippet}

<!-- A member's move picker: under its row when wide, the whole screen at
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
					preEvolutions={pickerPreEvolutions}
					{moveDetails}
					taken={[...pickerMember.moveNames.map(moveKey), ...writingMoves]}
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

<!-- A member's held-item picker: under its row when wide, the whole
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
stages after it up to a branch, then as many of the line's other branches as
the card has room for and "+N" for the rest (TeamEvolutionStrip). A
stage later than the team's generation is dashed and faded, with a "not in
Gen N" note under the strip (titles have no hover on a phone) unless the
member's own chip already says it; it can still be chosen. -->
{#snippet evolutionStripView(team: TeamNote, member: TeamMemberState, strip: EvolutionStrip)}
	<TeamEvolutionStrip
		{strip}
		titleOf={(stage) => stageTitle(stage, team)}
		onPick={(stage) => replaceWith(team, member, stage)}
		onMore={(anchor, stages) => openBranches(anchor, team, member, stages)}
	/>
	{#if team.generation !== null && member.uncounted !== "later-generation" && strip.stages.some((s) => s.laterGeneration)}
		<p class="evo-note">Dashed: not in Gen {team.generation}</p>
	{/if}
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
		/* A list this narrow still shows six sprites; the cards need the rest.
		The page cap below is the detail screen's. */
		grid-template-columns: 208px minmax(0, 1fr);
		gap: var(--lk-space-6);
		align-items: start;
		max-width: 1160px;
		margin: 0 auto;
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
		gap: var(--lk-space-3);
		margin-bottom: var(--lk-space-2);
	}
	.team-list-title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--lk-space-2);
		width: 100%;
	}
	/* button.new-team: Obsidian's button rules otherwise win the kit button's
	rest state (root CLAUDE.md, Styles). */
	button.new-team {
		gap: 6px;
		height: auto;
		padding: 4px 10px;
		font-size: 0.85em;
	}
	button.new-team.lk-button--primary {
		background: var(--lk-accent);
		color: var(--lk-text-on-accent);
	}
	.team-list ul,
	.roster,
	.headlines,
	.team-warnings {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.team-list ul {
		display: flex;
		flex-direction: column;
		gap: var(--lk-space-2);
	}
	/* button.team-row: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). */
	button.team-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: "name gen" "sprites sprites";
		align-items: baseline;
		gap: var(--lk-space-1) var(--lk-space-2);
		width: 100%;
		height: auto;
		padding: var(--lk-space-2) var(--lk-space-3);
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
		border-color: color-mix(in srgb, var(--lk-accent) 60%, var(--lk-border));
		background: var(--lk-accent-soft);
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
		font-size: 0.8em;
	}
	.team-row-gen.missing {
		color: var(--lk-warning);
	}
	/* One column per place, so a team's size reads at a glance; a seventh
	member wraps. */
	.team-row-sprites {
		grid-area: sprites;
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		justify-items: center;
		align-items: center;
	}
	.phone .team-row-sprites {
		max-width: 240px;
	}
	.mini-sprite {
		width: 32px;
		height: 32px;
		image-rendering: pixelated;
	}
	.mini-sprite.empty {
		display: grid;
		place-items: center;
	}
	.mini-sprite.empty i {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--lk-border-strong);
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
		width: 100%;
	}
	/* At the title row's far end, away from the name and its pills; quiet
	until pointed at, since it is rarely wanted. button.delete-team: Obsidian's
	button rules otherwise win the rest state (root CLAUDE.md, Styles). */
	button.delete-team,
	.delete-confirm {
		margin-left: auto;
	}
	button.delete-team {
		gap: var(--lk-space-1);
		color: var(--lk-text-muted);
	}
	button.delete-team:hover {
		color: var(--lk-danger);
	}
	.delete-confirm {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--lk-space-2);
	}
	.delete-question {
		font-size: 0.9em;
	}
	.team-folder {
		color: var(--lk-text-muted);
		font-size: 0.85em;
	}
	/* At the row's right end, where the detail screen has Quick check. */
	.team-add {
		flex: 0 1 240px;
		margin-left: auto;
	}
	.phone .team-add {
		flex: 1 1 100%;
	}
	/* Obsidian's .dropdown, shaped as a pill. The unset one is the warning:
	the team has no generation the plugin can use. */
	.generation-pill {
		border-radius: var(--lk-radius-pill);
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
		font-size: 0.85em;
		white-space: normal;
	}
	/* Three across when wide, so a full team is two rows of three and never
	leaves one over (the 30% floor stops a fourth column); two in a narrower
	pane, one on a phone. */
	.roster {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(max(210px, 30%), 1fr));
		gap: var(--lk-space-2);
		width: 100%;
	}
	/* The detail screen's panel. */
	.member-card {
		border: 1px solid var(--lk-border);
		border-radius: var(--lk-radius-m);
		background: var(--lk-surface-chrome);
	}
	/* Never a positioning root: the ability picker's Info popover is placed
	against the screen from inside here. */
	.member-card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--lk-space-2);
		min-width: 0;
		padding: 10px;
	}
	.member-head {
		container: member-head / inline-size;
		position: relative;
		display: flex;
		gap: 10px;
		width: 100%;
	}
	.member-id {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
		min-width: 0;
	}
	/* PokeAPI names are lower-case; the table capitalizes them the same way.
	The right padding keeps a long name clear of the Remove button. */
	.member-name {
		max-width: 100%;
		padding-right: 20px;
		overflow-wrap: anywhere;
		font-weight: 600;
		line-height: 1.25;
		text-transform: capitalize;
	}
	.member-types {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	/* button.member-remove: Obsidian's button rules otherwise win the rest
	state (root CLAUDE.md, Styles). Always drawn, since touch has no hover. */
	button.member-remove {
		position: absolute;
		top: -6px;
		right: -6px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: none;
		border-radius: var(--lk-radius-s);
		background: transparent;
		box-shadow: none;
		color: var(--lk-text-faint);
		cursor: pointer;
		transition: color var(--lk-duration-fast) ease-out, background-color var(--lk-duration-fast) ease-out;
	}
	button.member-remove:hover:not(:disabled),
	button.member-remove:focus-visible {
		background: var(--lk-danger-soft);
		color: var(--lk-danger);
	}
	.phone button.member-remove {
		width: 36px;
		height: 36px;
	}
	/* A free place. Only the first is a control; the rest show how many the
	team still has. */
	.free-place {
		display: flex;
		min-height: 94px;
		border: 1px dashed var(--lk-border-strong);
		border-radius: var(--lk-radius-m);
	}
	.phone .free-place {
		min-height: 56px;
	}
	button.free-place-add {
		flex: 1;
		gap: 6px;
		height: auto;
		border: none;
		border-radius: inherit;
		background: transparent;
		box-shadow: none;
		color: var(--lk-text-muted);
		cursor: pointer;
	}
	button.free-place-add:hover {
		background: var(--lk-surface-hover);
		color: var(--lk-text);
	}
	.evo-note {
		margin: 0;
		color: var(--lk-text-muted);
		font-size: 0.75em;
	}
	/* Faded but for Remove and the chip that says why: both are there to be
	used. */
	.member-card.uncounted {
		border-style: dashed;
		background: transparent;
	}
	.member-card.uncounted .member-id,
	.member-card.uncounted .head-stats,
	.member-card.uncounted .member-set,
	.member-card.uncounted :global(.member-well) {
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
	.member-card > .lk-chip {
		font-size: 0.8em;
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
	/* What the member carries: ability over item with its stats beside them, then
	its moves two by two, as a battle's move menu lays them out. Equal halves
	throughout, so every card's cells line up with its neighbours'. On a
	one-column phone ability and item share a row and the stats are in the
	head (statsInHead). */
	.member-set-box {
		container: member / inline-size;
		width: 100%;
	}
	.member-set {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px;
		width: 100%;
	}
	.member-top {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px;
	}
	.member-top.with-stats .set-cell {
		grid-column: 1;
	}
	/* Both rows, whatever is in them: Gen 2 has no ability row, and Gen 1
	neither, so there the stats take the whole width. */
	.set-stats {
		grid-column: 2;
		grid-row: 1 / span 2;
		min-height: 40px;
	}
	.set-stats:only-child {
		grid-column: 1 / -1;
	}
	/* Under the Remove button. */
	.head-stats {
		flex: none;
		align-self: flex-end;
		width: 104px;
		height: 44px;
	}
	/* Room for two types beside it on the narrowest phones; the strip drops its
	numbers at the same width. */
	@container member-head (width < 290px) {
		.head-stats {
			width: 72px;
		}
	}
	.move-slots {
		display: contents;
	}
	/* button.set-cell: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). */
	button.set-cell {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: 4px;
		min-width: 0;
		height: 26px;
		padding: 0 8px;
		border: 1px solid transparent;
		border-radius: var(--lk-radius-s);
		background: color-mix(in srgb, var(--lk-text) 6%, transparent);
		box-shadow: none;
		color: var(--lk-text);
		font-size: 0.8em;
		font-weight: 400;
		text-align: left;
		cursor: pointer;
	}
	button.set-cell:hover {
		background: color-mix(in srgb, var(--lk-text) 12%, transparent);
	}
	.phone button.set-cell {
		height: 32px;
	}
	/* Two phone columns stack these two: no taller than they must be. */
	.phone .with-stats button.set-cell {
		height: 26px;
	}
	.cell-label {
		flex: none;
		color: var(--lk-text-muted);
	}
	.cell-value {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Half a row has no room for both: the value, or the label while empty. */
	.set-cell:not(.empty) .cell-label,
	.set-cell.empty .cell-label + .cell-value {
		display: none;
	}
	/* The species' only ability, not written: counted, but not a choice. */
	button.ability-cell.implied .cell-value,
	button.set-cell.empty .cell-value {
		color: var(--lk-text-muted);
	}
	button.ability-cell.implied .cell-value {
		font-style: italic;
	}
	button.set-cell.empty {
		border: 1px dashed var(--lk-border);
		background: transparent;
		color: var(--lk-text-muted);
	}
	button.set-cell.empty:hover {
		background: var(--lk-surface-hover);
	}
	/* Can't be had in the team's generation or game: kept and counted, flagged.
	Inset, so neighbouring cells' outlines never touch. */
	button.set-cell.illegal {
		border-color: var(--lk-warning);
		box-shadow: inset 0 0 0 1px var(--lk-warning);
	}
	/* Tighter than the other cells: two icons share its line with the name. */
	button.move-cell {
		gap: 5px;
		padding: 0 5px;
	}
	button.move-cell :global(.badge-icon) {
		flex: none;
	}
	.move-cell .cell-value {
		flex: 1;
	}
	button.move-cell.empty {
		justify-content: center;
	}
	/* Three cards across a ~1100px leaf leave half a card ~117px, and "Thunder
	Punch" between two icons needs all of it. */
	@container member (width < 260px) {
		button.move-cell {
			gap: 3px;
			padding: 0 3px;
			font-size: 0.74em;
		}
		button.move-cell :global(.badge-icon) {
			width: 14px;
			height: 14px;
		}
	}
	/* Less than that (two cards across an ~800px leaf): a move a row. */
	@container member (width < 230px) {
		button.move-cell {
			grid-column: 1 / -1;
			gap: 5px;
			padding: 0 5px;
			font-size: 0.8em;
		}
	}
	/* Loading or couldn't load: not counted. An unknown move is not counted
	either, but is styled as illegal: the user's to fix, not the network's. */
	button.move-cell.pending {
		border: 1px dashed var(--lk-border-strong);
		opacity: 0.55;
	}
	.picker-slot {
		width: 100%;
	}
	/* A whole row of the roster, under its member's row. The picker takes
	the accent border the picking card is outlined in, so the two read as one. */
	.picker-row {
		grid-column: 1 / -1;
		min-width: 0;
		margin-top: 4px;
	}
	.member-card.picking {
		border-color: var(--lk-accent);
		box-shadow: 0 0 0 1px var(--lk-accent);
	}
	.picker-row :global(.move-picker),
	.picker-row :global(.item-picker) {
		border-color: var(--lk-accent);
		box-shadow: 0 0 0 1px var(--lk-accent);
	}
	/* Zero high, so it moves nothing; the notch sits on the picker's top edge
	at the middle of the member's column (the roster's gap is --lk-space-2). */
	.picker-notch-track {
		position: relative;
		height: 0;
	}
	.picker-notch {
		position: absolute;
		z-index: 1;
		top: -6px;
		left: calc((100% + var(--lk-space-2)) * (var(--pkdx-picker-col) + 0.5) / var(--pkdx-roster-columns) - var(--lk-space-2) / 2 - 7px);
		width: 14px;
		height: 14px;
		border-top: 2px solid var(--lk-accent);
		border-left: 2px solid var(--lk-accent);
		background: var(--lk-surface);
		transform: rotate(45deg);
	}
	/* The tabs under an open team (utils/teamTabs.ts), as the detail screen's.
	button.team-tab: Obsidian's button rules otherwise win the rest state
	(root CLAUDE.md, Styles). */
	.team-tabs-bar {
		width: 100%;
	}
	/* Held at the top of the phone's scroll, filling the scroller's padding
	above it (src/view/CLAUDE.md, sticky children). */
	.phone .team-tabs-bar {
		position: sticky;
		top: calc(-1 * var(--lk-space-4));
		z-index: 5;
		margin-top: calc(-1 * var(--lk-space-4));
		padding: calc(var(--lk-space-4) + 6px) 0 6px;
		background: var(--lk-surface);
	}
	.team-tabs {
		display: flex;
		gap: 4px;
		padding: 4px;
		border: 1px solid var(--lk-border);
		border-radius: 10px;
		background: var(--lk-surface-sunken);
	}
	button.team-tab {
		flex: 1;
		min-width: 0;
		height: auto;
		padding: 6px 2px;
		border: none;
		border-radius: 7px;
		background: transparent;
		box-shadow: none;
		color: var(--lk-text-muted);
		font-size: 0.85em;
		cursor: pointer;
	}
	button.team-tab:hover {
		color: var(--lk-text);
	}
	button.team-tab.active {
		background: var(--lk-surface);
		box-shadow: var(--shadow-s);
		color: var(--lk-text);
		font-weight: 600;
	}
	/* No scroll anchoring: a swapped tab would pull the page after it. */
	.team-tab-body {
		overflow-anchor: none;
		display: flex;
		flex-direction: column;
		gap: var(--lk-space-3);
		width: 100%;
	}
	.headlines {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-weight: 600;
	}
</style>

