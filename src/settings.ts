import { Notice, PluginSettingTab, type ButtonComponent, type Setting, type SettingDefinitionItem, type SettingGroupItem } from "obsidian";
import { DEFAULT_ENABLED_GENERATIONS, GENERATIONS } from "./data/constants";
import { portraitRenderFor } from "./data/imageSet";
import { DEFAULT_LAYOUT_BY_WIDTH_CLASS } from "./utils/browseLayout";
import { DEFAULT_CARD_SIZE_BY_WIDTH_CLASS } from "./utils/cardView";
import { DEFAULT_CARD_FIELDS, DEFAULT_VISIBLE_FIELDS } from "./utils/fields";
import { DEFAULT_FONT_ROLE_SETTINGS, FONT_ROLE_KEYS, fontSourceOptions, type FontRole } from "@lhak/style/obsidian-helpers";
import type { PluginSettings, ViewSettings } from "./data/types";
import type PokedexPlugin from "./main";
import { describeGenerationAction, describeGenerationRunNotice, describeGenerationStatus } from "./utils/generationCacheDescription";
import { formatBytes } from "./utils/formatBytes";
import { resolveGenerationToggle } from "./utils/generationToggle";
import { readControlValue, writeControlValue } from "./utils/settingsControlKeys";
import { GenerationCacheController } from "./view/GenerationCacheController";

export const DEFAULT_SETTINGS: PluginSettings = {
	...DEFAULT_FONT_ROLE_SETTINGS,
	enabledGenerations: DEFAULT_ENABLED_GENERATIONS,
	spriteStyle: "official-artwork",
	gridDensity: "comfortable",
	defaultSortColumn: "id",
	visibleFields: DEFAULT_VISIBLE_FIELDS,
	cardFields: DEFAULT_CARD_FIELDS,
	useTypeIcons: false,
	useCategoryIcons: false,
	// Latest supported generation by default, so a fresh install (or anyone
	// who never touches the Active Gen selector) sees exactly the same
	// stats/moves/flavor text as before this setting existed.
	activeGen: Math.max(...GENERATIONS.map((g) => g.id)),
	favoritePokemonIds: [],
	reduceMotion: false,
	teamFolder: "Pokédex teams/",
	layoutByWidthClass: { ...DEFAULT_LAYOUT_BY_WIDTH_CLASS },
	cardSizeByWidthClass: { ...DEFAULT_CARD_SIZE_BY_WIDTH_CLASS },
};

// A control's key names a ViewSettings field. Obsidian types it as any
// string, so a mistyped key would compile, read undefined and save a junk
// field; this makes it a typecheck error. A Local preference key fails too:
// setControlValue saves through saveSettings, which never tells the other
// leaves' LocalPreferences mirrors (ADR-0012).
type SettingKey = keyof ViewSettings;

export class PokedexSettingTab extends PluginSettingTab {
	constructor(app: import("obsidian").App, private plugin: PokedexPlugin) {
		super(app, plugin);
	}

	// Per-generation cache/refresh runs (see the "Cache"/"Refresh" button in
	// generationRow) are network-bound and can outlive this tab being open: closing
	// Settings (or switching to another tab) doesn't stop them by itself.
	// hide() cancels whatever's in flight so a stale run doesn't keep going in
	// the background and race a fresh one started after reopening. Only covers
	// cache/refresh, not the Delete button: clearRange has no isCancelled hook,
	// since it's a bounded local disk sweep, not a network fetch loop.
	private cancelActiveRuns: (() => void)[] = [];
	// Each generation's status re-read, for a Sprite style switch: which large
	// images count as cached depends on the render (see getCacheStatus), so
	// "151/151" for artwork reads 0/151 for HOME.
	private refreshCacheStatuses: (() => void)[] = [];

	hide(): void {
		for (const cancel of this.cancelActiveRuns) cancel();
		this.cancelActiveRuns = [];
	}

	// The tab is declarative (Obsidian 1.13+): plain controls bind through
	// getControlValue/setControlValue below, and the rows that need live state
	// (cache progress, cache size) are `render` rows. update() re-reads all of
	// this, which is how the Clear cache button refreshes the statuses.
	getSettingDefinitions(): SettingDefinitionItem<SettingKey>[] {
		// A render row is rebuilt on every update(), so the registries restart here.
		this.refreshCacheStatuses = [];
		return [
			{ type: "group", heading: "Generations", items: GENERATIONS.map((gen) => this.generationRow(gen)) },
			{
				type: "group",
				heading: "Display",
				items: [
					{
						name: "Active gen",
						desc: "Which generation's abilities, typing, stats, EV yield, held items, capture locations, moves and flavor text to show, for example Gen 3 for the FireRed, LeafGreen and Emerald data. Moves and flavor text fall back to another generation where the chosen one has none for a species. Independent of which generations are enabled above.",
						control: {
							type: "dropdown",
							key: "activeGen",
							options: Object.fromEntries(GENERATIONS.map((gen) => [String(gen.id), gen.name])),
						},
					},
					{
						name: "Sprite style",
						desc: "Which artwork to feature in the detail view header.",
						control: {
							type: "dropdown",
							key: "spriteStyle",
							options: { "official-artwork": "Official artwork", home: "3D model render", sprite: "In-game sprite" },
						},
					},
					{
						name: "Grid density",
						desc: "Row height/sprite size in the browse table.",
						control: { type: "dropdown", key: "gridDensity", options: { comfortable: "Comfortable", compact: "Compact" } },
					},
					{
						name: "Type icons",
						desc: "Show an icon instead of the type name on type badges.",
						control: { type: "toggle", key: "useTypeIcons" },
					},
					{
						name: "Category icons",
						desc: "Show an icon instead of the name for a move's category (physical, special or status) in the move table.",
						control: { type: "toggle", key: "useCategoryIcons" },
					},
					{
						name: "Default sort column",
						control: { type: "dropdown", key: "defaultSortColumn", options: { id: "Dex number", name: "Name" } },
					},
				],
			},
			{
				type: "group",
				heading: "Teams",
				items: [
					{
						name: "Team folder",
						desc: "Where new team notes are created; the folder is made on first use. A note with pokedex: team is a team in any folder.",
						// A folder control is a text input with a vault-folder suggester, so a
						// folder that doesn't exist yet can still be typed. teamFolderPath reads
						// "Pokédex teams" and "Pokédex teams/" as one folder.
						control: { type: "folder", key: "teamFolder", placeholder: DEFAULT_SETTINGS.teamFolder },
					},
				],
			},
			{
				type: "group",
				heading: "Appearance",
				items: [
					...this.fontRows("heading", "Heading font", "Font for the table, section headers, and hover-popover text."),
					...this.fontRows("body", "Body font", "Font for the detail screen's flavor text."),
					...this.fontRows("mono", "Monospace font", "Font for stats and other numeric/data-style text."),
					{
						name: "Reduce motion",
						desc: "Make hover fades and other transitions instant. Your system's reduce-motion setting does this too.",
						control: { type: "toggle", key: "reduceMotion" },
					},
				],
			},
			{
				type: "group",
				heading: "Cache",
				items: [
					{
						name: "Cached data",
						desc: "Loading...",
						render: (setting) => {
							void this.plugin.cache.getSizeBytes().then((bytes) => {
								setting.setDesc(`${formatBytes(bytes)} of PokeAPI JSON and images cached on this device.`);
							}, () => setting.setDesc("Couldn't read the cache size."));
						},
					},
					{
						name: "Clear cache",
						desc: "Deletes all cached PokeAPI JSON and images; they'll be re-fetched next time you browse.",
						render: (setting) => {
							setting.addButton((button) =>
								button
									.setButtonText("Clear cache")
									.setDestructive()
									.onClick(async () => {
										// Disabled at once, so a second click can't start a second
										// clear; update() rebuilds the row, enabled, either way.
										button.setDisabled(true);
										try {
											await this.plugin.repository.clearAll();
											new Notice("Pokedex: cache cleared.");
										} catch {
											new Notice("Pokedex: couldn't clear the cache.");
										} finally {
											this.update();
										}
									}),
							);
						},
					},
				],
			},
		];
	}

	// The key routing lives in utils/settingsControlKeys.ts, which throws on a
	// key that isn't a View setting.
	getControlValue(key: string): unknown {
		return readControlValue(this.plugin.settings, key);
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const effects = writeControlValue(this.plugin.settings, key, value);
		await this.plugin.saveSettings();
		if (effects.refreshCacheStatuses) for (const refresh of this.refreshCacheStatuses) refresh();
		if (effects.refreshVisibility) this.refreshDomState();
	}

	private settingsRecord(): Record<string, unknown> {
		return this.plugin.settings as unknown as Record<string, unknown>;
	}

	// The @lhak/style font-role pair: a source dropdown, and the custom family
	// field shown only while "Custom" is chosen. A row hidden by visible() is
	// not found by the settings search either; searching the role's name finds
	// the dropdown, which reveals it. The field saves on every
	// keystroke; saveSettings re-applies the roles on each open view's
	// contentEl (PokedexView.refresh) without remounting it.
	private fontRows(role: FontRole, name: string, desc: string): SettingGroupItem<SettingKey>[] {
		const keys = FONT_ROLE_KEYS[role];
		return [
			{
				name,
				desc,
				control: { type: "dropdown", key: keys.source, options: fontSourceOptions("Pokedex default (theme fonts)") },
			},
			{
				name: `${name} family`,
				control: { type: "text", key: keys.custom, placeholder: "Font family name" },
				visible: () => this.settingsRecord()[keys.source] === "custom",
			},
		];
	}

	// A render row, not controls: enabledGenerations is one array, not a key per
	// generation, and turning off the last one must flip the toggle back, which
	// a control does not offer. The row is still found by the settings search.
	private generationRow(gen: (typeof GENERATIONS)[number]): SettingGroupItem<SettingKey> {
		const baseDesc = `National dex #${gen.start}-${gen.end}.`;
		return {
			name: gen.name,
			desc: baseDesc,
			render: (setting: Setting) => {
				let actionButton: ButtonComponent | undefined;
				let deleteButton: ButtonComponent | undefined;
				const controller = new GenerationCacheController(this.plugin.repository, gen, () =>
					portraitRenderFor(this.plugin.settings.spriteStyle),
				);
				let cancelled = false;
				const cancel = () => {
					cancelled = true;
				};
				this.cancelActiveRuns.push(cancel);

				const applyActionButtonIcon = () => {
					const { icon, tooltip } = describeGenerationAction(controller.actionKind);
					actionButton?.setIcon(icon).setTooltip(tooltip);
				};

				const applyDesc = () => {
					setting.setDesc(describeGenerationStatus(baseDesc, controller.status, null));
					applyActionButtonIcon();
				};

				// Cache status is a disk-existence check per id (see
				// getCacheStatus), not free: fetched once on open, again after
				// this generation's own Cache or Refresh finishes, and for every row
				// after any row's Delete, not on every re-render of the tab. A Delete
				// can change another row's count: Delete Gen 7 evicts Alolan Rattata,
				// which Gen 1's status counts (CONTEXT.md "Regional form", ADR-0006).
				// A Refresh evicts and re-stores only what its own row counts.
				const refreshCacheDesc = async () => {
					await controller.refreshStatus();
					applyDesc();
				};
				void refreshCacheDesc();
				this.refreshCacheStatuses.push(() => void refreshCacheDesc());

				// Shared disable-during-run bookkeeping for both buttons below:
				// this is presentation state (ButtonComponent.setDisabled), which is
				// this caller's job, not the controller's (see its own header comment).
				const withButtonsDisabled = async (fn: () => Promise<void>) => {
					actionButton?.setDisabled(true);
					deleteButton?.setDisabled(true);
					try {
						await fn();
					} finally {
						actionButton?.setDisabled(false);
						deleteButton?.setDisabled(false);
					}
					applyDesc();
				};

				setting.addButton((button) => {
					actionButton = button;
					button.setCta().onClick(async () => {
						const kind = controller.actionKind;
						await withButtonsDisabled(async () => {
							const uncached = await controller.run((loaded, total) => {
								setting.setDesc(describeGenerationStatus(baseDesc, controller.status, { kind, loaded, total }));
							}, () => cancelled);
							new Notice(describeGenerationRunNotice(gen.name, kind, uncached));
						});
					});
					applyActionButtonIcon();
				});

				setting.addButton((button) => {
					deleteButton = button;
					button
						.setIcon("trash-2")
						.setTooltip("Delete this generation's cached data")
						.setDestructive()
						.onClick(async () => {
							await withButtonsDisabled(async () => {
								await controller.clear();
								new Notice(`Pokedex: ${gen.name} cache cleared.`);
							});
							for (const refresh of this.refreshCacheStatuses) refresh();
						});
				});

				setting.addToggle((toggle) =>
					toggle
						.setValue(this.plugin.settings.enabledGenerations.includes(gen.id))
						.onChange(async (value) => {
							const result = resolveGenerationToggle(this.plugin.settings.enabledGenerations, gen.id, value);
							if (!result.allowed) {
								new Notice("Pokedex: at least one generation must stay enabled.");
								toggle.setValue(true);
								return;
							}
							this.plugin.settings.enabledGenerations = result.enabled;
							await this.plugin.saveSettings();
						}),
				);

				// A re-render (update()) drops this row; stop its run with it.
				return cancel;
			},
		};
	}
}
