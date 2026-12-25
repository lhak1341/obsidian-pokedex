<script lang="ts">
	import { Notice, Platform } from "obsidian";
	import { onMount, setContext, tick, untrack } from "svelte";
	import type { PokedexRepository } from "../data/PokedexRepository";
	import type { LocalPreferenceValues, PokedexTableRow, ViewSettings } from "../data/types";
	import type { BrowseLayout } from "../utils/browseLayout";
	import type { CardSize } from "../utils/cardView";
	import { paneWidth } from "../utils/paneWidth";
	import type { LocalPreferences } from "../utils/localPreferences";
	import { matchesGenerations } from "../utils/filterPokemon";
	import { type DetailNavigationState, type NavRecord, type NavScreen, type ScrollInstruction, TEAMS_RECORD } from "./DetailNavigationState";
	import type { TeamSource } from "./VaultTeams";
	import { appendTeamMember, labelTeams, teamNameFromPath } from "../utils/teamNote";
	import { pokemonNameText } from "../utils/pokemonDisplay";
	import { type FavoriteMenuDeps, type MenuItemSpec, openPokemonMenu, teamMenuItems } from "./favoriteMenu";
	import TeamScreen from "./components/TeamScreen.svelte";
	import { LEAF_COMMANDS_CONTEXT, type LeafCommandRegistry } from "./LeafCommandRegistry";
	import DetailScreen from "./components/DetailScreen.svelte";
	import BrowseScreen from "./components/BrowseScreen.svelte";
	import { SCROLLER_CONTEXT, type ScrollerGetter } from "./viewportWatch";
	import { provideSpriteSource } from "./spriteSource";
	import Icon from "./components/Icon.svelte";

	let {
		repository, initialSettings, leafEl, preferences, navState, commands, teams, openSettings, onNavigate,
	}: {
		repository: PokedexRepository;
		// The settings at mount. Later changes arrive through applySettings.
		initialSettings: ViewSettings;
		// The Pokedex leaf, whose width decides the width class.
		leafEl: HTMLElement;
		preferences: LocalPreferences;
		navState: DetailNavigationState;
		// The leaf's Leaf hotkey handlers (LeafCommandRegistry.ts), owned by
		// PokedexView so an app mounted again on the same leaf keeps the same
		// registry. The screens register into it through context.
		commands: LeafCommandRegistry;
		// The vault's team notes (VaultTeams.ts).
		teams: TeamSource;
		// Opens the plugin's settings tab (the Team screen's "Gen N is off").
		openSettings: () => void;
		onNavigate: (record: NavRecord) => void;
	} = $props();
	setContext(LEAF_COMMANDS_CONTEXT, untrack(() => commands));
	provideSpriteSource(untrack(() => repository));

	// A settings change reaches the mounted app through applySettings, called
	// by PokedexView.refresh: nothing remounts, so filters, sort, scroll and the
	// open screen survive it. Each call is a fresh copy, since the settings tab
	// changes the plugin's settings object in place and handing over the same
	// object again would change nothing here.
	let settings = $state.raw<ViewSettings>(untrack(() => initialSettings));

	export function applySettings(next: ViewSettings): void {
		settings = next;
	}

	// Favourites, Fields and the layout per width class live in the plugin's
	// one LocalPreferences (ADR-0012), shared by every open Pokedex leaf. This
	// is the reactive mirror: it writes through the holder and re-reads on
	// every change from any leaf, so a favourite toggled in a sidebar leaf
	// shows in the main pane at once, and neither saves over the other.
	// $state.raw: only ever reassigned, and its arrays are the plugin's own.
	let prefs = $state.raw<LocalPreferenceValues>(untrack(() => preferences.get()));
	onMount(() => preferences.subscribe((values) => (prefs = values)));

	// Favourites sit above both screens: the table, Card view and the detail
	// screen read one set.
	const favoriteIds = $derived<ReadonlySet<number>>(new Set(prefs.favoritePokemonIds));
	const toggleFavorite = (id: number) => preferences.toggleFavorite(id);

	// The browse layout follows the Pokedex leaf's width, not the device's: a
	// ResizeObserver on the leaf feeds pane, and each width class shows its own
	// saved choice, so resizing across 600px switches to that class's layout.
	// The toggle writes only the current class. pane also holds the detail
	// screen's band (phone, rail, three columns: #32, #33). Measured at mount,
	// so a Narrow pane never draws the table first; a hidden leaf's fallback
	// and the keep-on-0 rule are paneWidth's (utils/paneWidth.ts). $state.raw:
	// paneWidth returns the same object when nothing changed, so reassigning
	// it every resize re-renders nothing.
	let pane = $state.raw(untrack(() => paneWidth(leafEl.getBoundingClientRect().width)));
	const layout = $derived(prefs.layoutByWidthClass[pane.widthClass]);

	const cardSize = $derived(prefs.cardSizeByWidthClass[pane.widthClass]);
	function setCardSize(next: CardSize) {
		preferences.setCardSize(pane.widthClass, next);
	}
	function setLayout(next: BrowseLayout) {
		preferences.setLayout(pane.widthClass, next);
	}

	function onLeafResize(width: number) {
		pane = paneWidth(width, pane);
	}

	onMount(() => {
		const observer = new ResizeObserver((entries) => {
			const entry = entries[entries.length - 1];
			onLeafResize(entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width);
		});
		observer.observe(leafEl);
		return () => observer.disconnect();
	});

	// View history is the tab's own Obsidian navigation history (CONTEXT.md).
	// PokedexView owns navState and the leaf: a new screen goes out through
	// onNavigate, and every entry (new, back/forward, restart) comes back in
	// through show() below. navState is a plain, non-reactive class (Svelte 5's
	// $state proxies plain objects, not class instances), so screen/selectedId
	// are the reactive mirror, re-assigned after every call. Seeded from it, so
	// an app that mounts again on the same leaf (onOpen firing twice) keeps the
	// screen.
	let screen = $state<NavScreen>(untrack(() => navState.screen));
	let selectedId = $state<number | null>(untrack(() => navState.selectedId));
	let teamPath = $state<string | null>(untrack(() => navState.teamPath));

	// The browse rows: every Pokémon in the Data pack whose own generation is on.
	// Through a derived of its own, since applySettings hands over a new settings
	// object on every save and BrowseScreen's deriveds re-run on a new array: the
	// enabled list is a new array only when a generation was toggled.
	const enabledGenerations = $derived(settings.enabledGenerations);
	const rows = $derived(repository.getTableRows().filter((row) => matchesGenerations(row, enabledGenerations)));

	// This root div is the actual scroll container (Obsidian's own contentEl
	// wrapping it fits exactly to the leaf and never overflows — verified via
	// dev tools: contentEl's scrollHeight === clientHeight, while this element's
	// doesn't). Table and detail share it, so entering/leaving detail has to
	// manage scroll position explicitly rather than letting whatever position
	// the table was left at carry straight over. The screens read it through
	// SCROLLER_CONTEXT (viewportWatch.ts); $state so an effect that read it
	// before the bind re-runs once it binds.
	let rootEl = $state<HTMLDivElement | undefined>();
	setContext<ScrollerGetter>(SCROLLER_CONTEXT, () => rootEl);

	// The Scroll-to-top button (CONTEXT.md): mobile only, on the browse screen,
	// once the list is scrolled more than a screen down. A desktop has the
	// scrollbar and the Home key; a phone's list of 1,082 has neither.
	const mobile = Platform.isMobile;
	let scrolledFar = $state(false);
	function onScroll() {
		if (rootEl) scrolledFar = rootEl.scrollTop > rootEl.clientHeight;
	}
	// Smooth unless Reduce motion is on (the setting or the OS): both zero
	// --lk-duration-base on the root (styles.src.css), so one read covers both.
	function scrollToTop() {
		if (!rootEl) return;
		const instant = getComputedStyle(rootEl).getPropertyValue("--lk-duration-base").trim() === "0s";
		rootEl.scrollTo({ top: 0, behavior: instant ? "instant" : "smooth" });
	}

	// Mirrors screen/selectedId from navState, then executes the returned
	// ScrollInstruction — the one piece of work navState can't do itself
	// since it stays DOM-free on purpose (see DetailNavigationState.ts).
	// BrowseScreen stays mounted (see template — it's hidden via CSS while
	// viewing detail, not destroyed, so its filters/sort/column state
	// survive) but restoring a non-zero scroll position still needs the DOM
	// to have un-hidden it first, or the browser clamps the scrollTop write
	// to whatever the still-collapsed height allows.
	async function applyNavigation(instruction: ScrollInstruction) {
		screen = navState.screen;
		selectedId = navState.selectedId;
		teamPath = navState.teamPath;
		if (instruction.kind === "reset") {
			rootEl?.scrollTo(0, 0);
		} else if (instruction.kind === "restore") {
			await tick();
			rootEl?.scrollTo(0, instruction.top);
		}
	}

	// Called by PokedexView.setState for every history entry; its return
	// tells the view whether the record changed anything (an entry or not).
	export function show(record: NavRecord): ScrollInstruction {
		const instruction = navState.setState(record, rootEl?.scrollTop ?? 0);
		void applyNavigation(instruction);
		return instruction;
	}

	// After PokedexView.followTeamRenames moved the open team to its note's new
	// path: the same screen, so no scroll change.
	export function syncTeamPath() {
		teamPath = navState.teamPath;
	}

	function openDetail(id: number) {
		onNavigate({ screen: "detail", pokemonId: id });
	}

	function backToTable() {
		onNavigate(navState.backToTable());
	}

	function openTeams() {
		onNavigate(TEAMS_RECORD);
	}

	function openTeam(path: string) {
		onNavigate({ screen: "team", teamPath: path });
	}

	// The Team screen's "New team": empty, at the Active Gen, which the team
	// then keeps (CONTEXT.md "Team").
	function createTeam(): Promise<string> {
		return teams.createTeam(settings.teamFolder, settings.activeGen, null);
	}

	function backToTeams() {
		onNavigate(navState.backToTeams());
	}

	// The Team items of the Pokémon menu (favoriteMenu.ts): browse's long-press
	// menu and the detail screen's team button. The teams are read when a menu
	// opens, so one made a moment ago is listed. They take the Pokémon, not an id
	// to look up in the rows: the detail screen can show one with no browse row
	// (an evolution card's, or the open one's, whose generation is off), and it
	// joins a team all the same (CONTEXT.md "Team member").
	type MenuPokemon = Pick<PokedexTableRow, "id" | "name" | "formLabel" | "pokemonName">;
	const rowsById = $derived(new Map(rows.map((row) => [row.id, row])));
	const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

	// Browse's menu, by id: every Pokémon it lists has a row.
	function browseTeamItems(id: number): MenuItemSpec[] {
		const row = rowsById.get(id);
		return row ? teamItems(row) : [];
	}

	function teamItems(pokemon: MenuPokemon): MenuItemSpec[] {
		// Menu titles and Notices are plain text: no capitalize CSS reaches them.
		const label = pokemonNameText(pokemon);
		return teamMenuItems(labelTeams(teams.list()), label, {
			onAdd: (path, teamLabel) => {
				teams.edit(path, (frontmatter) => appendTeamMember(frontmatter, pokemon.pokemonName)).then(
					() => new Notice(`Added ${label} to ${teamLabel}.`),
					(error: unknown) => new Notice(`Couldn't add ${label}: ${errorText(error)}`),
				);
			},
			// At the Active Gen, which the team then keeps (CONTEXT.md "Team").
			onNewTeam: () => {
				teams.createTeam(settings.teamFolder, settings.activeGen, pokemon.pokemonName).then(
					(path) => new Notice(`Created ${teamNameFromPath(path)} with ${label}.`),
					(error: unknown) => new Notice(`Couldn't create a team: ${errorText(error)}`),
				);
			},
		});
	}

	// The detail screen's team button: the same menu, under the button.
	function openTeamMenu(pokemon: MenuPokemon, anchor: HTMLElement) {
		const rect = anchor.getBoundingClientRect();
		const deps: FavoriteMenuDeps = {
			isFavorite: (id) => favoriteIds.has(id),
			onToggle: toggleFavorite,
			moreItems: () => teamItems(pokemon),
		};
		openPokemonMenu(pokemon.id, { at: "press", x: rect.left, y: rect.bottom, doc: anchor.ownerDocument }, deps);
	}
</script>

<div class="pokedex-view" bind:this={rootEl} onscroll={mobile ? onScroll : undefined}>
	<!-- BrowseScreen stays mounted under both screens (display:none rather
	than an {#if}/{:else if} swap) so its local filter/sort/column-visibility
	state survives a round trip through the detail view instead of resetting
	every time. -->
	<div class:hidden-screen={screen !== "table"}>
		<BrowseScreen
			{rows}
			density={settings.gridDensity}
			defaultSortColumn={settings.defaultSortColumn}
			visibleFields={prefs.visibleFields}
			cardFields={prefs.cardFields}
			useTypeIcons={settings.useTypeIcons}
			{repository}
			activeGen={settings.activeGen}
			{enabledGenerations}
			{favoriteIds}
			{layout}
			narrow={pane.widthClass === "narrow"}
			onLayoutChange={setLayout}
			{cardSize}
			onCardSizeChange={setCardSize}
			onToggleField={(key) => preferences.toggleField(key)}
			onToggleCardField={(key) => preferences.toggleCardField(key)}
			onToggleFavorite={toggleFavorite}
			onSelect={openDetail}
			onOpenTeams={openTeams}
			moreMenuItems={browseTeamItems}
		/>
	</div>
	{#if screen === "detail" && selectedId !== null}
		<DetailScreen
			{repository}
			id={selectedId}
			{rows}
			spriteStyle={settings.spriteStyle}
			useTypeIcons={settings.useTypeIcons}
			useCategoryIcons={settings.useCategoryIcons}
			activeGen={settings.activeGen}
			band={pane.band}
			isFavorite={favoriteIds.has(selectedId)}
			onToggleFavorite={toggleFavorite}
			onTeamMenu={openTeamMenu}
			onBack={backToTable}
			onSelect={openDetail}
		/>
	{/if}
	{#if screen === "teams" || screen === "team"}
		<!-- The phone band, not the Narrow pane: list and team side by side
		need the room the detail screen's rail gets. -->
		<TeamScreen
			{teams}
			{rows}
			loadEvolutionChain={async (id) => repository.getEvolutionChain(id)}
			loadLearnset={async (id) => repository.getLearnset(id)}
			loadMoveDetail={async (name) => repository.getMoveDetails(name)}
			getAbilityDescription={(name) => repository.getAbilityDescription(name)}
			loadItemImage={(name) => repository.getItemImage(name)}
			loadMoveDetails={async (names, onResult) => {
				await tick();
				for (const name of names) onResult(name, repository.getMoveDetails(name));
			}}
			{enabledGenerations}
			onOpenSettings={openSettings}
			useTypeIcons={settings.useTypeIcons}
			useCategoryIcons={settings.useCategoryIcons}
			phone={pane.band === "phone"}
			openPath={screen === "team" ? teamPath : null}
			onOpenTeam={openTeam}
			onCreateTeam={createTeam}
			onBackToTeams={backToTeams}
			onBackToTable={backToTable}
		/>
	{/if}
	{#if mobile && screen === "table"}
		<!-- Sticky at the scroller's bottom padding edge, which already clears
		Obsidian's floating phone nav bar (--view-bottom-spacing). A zero-height
		anchor, so it adds nothing to the list's height. -->
		<div class="scroll-top-anchor">
			<button
				type="button"
				class="lk-button lk-button--icon-only scroll-top"
				class:shown={scrolledFar}
				aria-label="Scroll to top"
				aria-hidden={!scrolledFar}
				tabindex={scrolledFar ? 0 : -1}
				onclick={scrollToTop}
			>
				<Icon name="arrow-up" size={20} strokeWidth={2.25} />
			</button>
		</div>
	{/if}
</div>

<style>
	.hidden-screen {
		display: none;
	}
	.scroll-top-anchor {
		position: sticky;
		bottom: 0;
		z-index: 20;
		height: 0;
	}
	/* button.scroll-top: Obsidian's own `button` rules otherwise win the rest
	state (root CLAUDE.md, Styles). Round, raised off the list by a shadow and
	the strong border (a surface fill alone vanishes against the view). */
	button.scroll-top {
		position: absolute;
		right: 0;
		bottom: var(--lk-space-2);
		width: 44px;
		height: 44px;
		border: 1px solid var(--lk-border-strong);
		border-radius: 50%;
		background: var(--lk-surface);
		box-shadow: var(--lk-shadow-s);
		color: var(--lk-text);
		opacity: 0;
		visibility: hidden;
		transform: translateY(8px);
		transition:
			opacity var(--lk-duration-base) ease-out,
			transform var(--lk-duration-base) ease-out,
			visibility var(--lk-duration-base);
	}
	button.scroll-top.shown {
		opacity: 1;
		visibility: visible;
		transform: none;
	}
</style>
