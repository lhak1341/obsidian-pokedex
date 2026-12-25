import { Notice, Plugin } from "obsidian";
import { bundledPack } from "./data/bundledPack";
import { IndexedDbCacheStore } from "./data/IndexedDbCacheStore";
import { deleteLegacyDiskCache, LEGACY_CACHE_NOTICE, legacyDiskCacheDirs } from "./data/legacyDiskCache";
import { PokeApiClient } from "./data/PokeApiClient";
import { PokedexRepository } from "./data/PokedexRepository";
import type { PluginSettings } from "./data/types";
import { DEFAULT_SETTINGS, PokedexSettingTab } from "./settings";
import { LocalPreferences } from "./utils/localPreferences";
import { hydrateSettings } from "./utils/settingsHydrate";
import { TeamRenames } from "./view/DetailNavigationState";
import { PokedexView, VIEW_TYPE_POKEDEX } from "./view/PokedexView";

// Not in obsidian.d.ts: the settings modal. open() shows it, and
// openTabById(manifest id) switches it to a plugin's tab.
type AppWithSettingModal = { setting: { open: () => void; openTabById: (id: string) => unknown } };

export default class PokedexPlugin extends Plugin {
	settings: PluginSettings = DEFAULT_SETTINGS;
	cache!: IndexedDbCacheStore;
	repository!: PokedexRepository;
	// Favourites, Fields and the layout per width class: saved without a
	// remount, shared live by every open Pokedex leaf (ADR-0012).
	preferences = new LocalPreferences(() => this.settings, () => this.saveData(this.settings));
	// Team notes renamed or moved this session, shared by every leaf's View
	// history (DetailNavigationState.ts).
	teamRenames = new TeamRenames();

	async onload(): Promise<void> {
		await this.loadSettings();

		this.cache = IndexedDbCacheStore.forVault(this.app);
		this.repository = new PokedexRepository(new PokeApiClient(), this.cache, bundledPack);
		// After layout, so deleting what older versions left never delays startup.
		this.app.workspace.onLayoutReady(() => {
			void this.removeSyncedCache();
			// Said to nobody: the user has nothing to do, and the next start tries again.
			this.repository.removeOldRecords().catch(() => undefined);
		});

		this.registerView(
			VIEW_TYPE_POKEDEX,
			(leaf) => new PokedexView(
				leaf,
				this.repository,
				() => this.settings,
				this.preferences,
				this.teamRenames,
				() => this.openSettingsTab(),
			),
		);

		// Recorded here, not per leaf, so a leaf opened later (or rebuilt by
		// stepping back from a note) still resolves an older team record.
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				this.teamRenames.record(oldPath, file.path);
				for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_POKEDEX)) {
					if (leaf.view instanceof PokedexView) leaf.view.followTeamRenames();
				}
			}),
		);
		this.registerEvent(this.app.vault.on("create", (file) => this.teamRenames.arrived(file.path)));

		this.addRibbonIcon("table-2", "Open pokedex", () => void this.activateView());
		this.addCommand({
			id: "open-pokedex",
			name: "Open",
			callback: () => void this.activateView(),
		});
		this.addCommand({
			id: "open-teams",
			name: "Open teams",
			callback: () => void this.openTeams(),
		});

		this.addSettingTab(new PokedexSettingTab(this.app, this));
	}

	// Every Pokedex view is gone by now, so no <img> still needs a blob URL.
	onunload(): void {
		this.repository?.dispose();
	}

	private async removeSyncedCache(): Promise<void> {
		const dirs = legacyDiskCacheDirs(this.app.vault.configDir, this.manifest);
		if (await deleteLegacyDiskCache(this.app.vault.adapter, dirs)) new Notice(LEGACY_CACHE_NOTICE);
	}

	async loadSettings(): Promise<void> {
		this.settings = hydrateSettings(await this.loadData(), DEFAULT_SETTINGS);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_POKEDEX)) {
			if (leaf.view instanceof PokedexView) leaf.view.refresh();
		}
	}

	// The Team screen's "Gen N is off" chip: the generations are turned on here.
	openSettingsTab(): void {
		const { setting } = this.app as unknown as AppWithSettingModal;
		setting.open();
		setting.openTabById(this.manifest.id);
	}

	async openTeams(): Promise<void> {
		await this.activateView();
		const view = this.app.workspace.getLeavesOfType(VIEW_TYPE_POKEDEX)[0]?.view;
		if (view instanceof PokedexView) view.openTeams();
	}

	async activateView(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_POKEDEX);
		if (existing.length > 0) {
			await this.app.workspace.revealLeaf(existing[0]);
			return;
		}
		const leaf = this.app.workspace.getLeaf("tab");
		await leaf.setViewState({ type: VIEW_TYPE_POKEDEX, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}
}
