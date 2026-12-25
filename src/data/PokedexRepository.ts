import type { CacheStore } from "./CacheStore";
import type { PackRecords } from "./DataPack";
import { browserObjectUrls, IMAGE_MEMORY_BUDGET_BYTES, ImageMemory, type ObjectUrls } from "./ImageMemory";
import { imagePath, type ImageSuffix, itemImagePath } from "./cachePaths";
import { collectChainIds } from "./chainIds";
import { type ImageBundle, imageField, imageUrl, itemImageUrl, largeImageSuffixes, type PortraitRender } from "./imageSet";
import type { CapturePlace, PackAbility, PackChain, PackChainNode, PackEncounters, PackForms, PackItem, PackLearnset, PackMoveDetail } from "./packParts";
import { PokeApiClient } from "./PokeApiClient";
import type {
	ChainMember,
	EvolutionNode,
	GigantamaxForm,
	MegaForm,
	MoveDetail,
	MoveEntry,
	PokedexEntry,
	PokedexTableRow,
	PortraitImageSource,
} from "./types";

// The images a detail screen shows of a Pokémon itself past its sprite, which
// is asked for by id (getSprite).
export type LargeImages = Omit<PortraitImageSource, "spriteDataUri">;

function byKey<K, T>(records: readonly T[], keyOf: (record: T) => K): Map<K, T> {
	return new Map(records.map((record) => [keyOf(record), record]));
}

// Every Pokémon's capture places, by its PokeAPI name, in the shape a row
// holds them. A Pokémon with none (a regional form's row among them) is absent.
function capturePlacesByName(encounters: readonly PackEncounters[]): Map<string, CapturePlace[]> {
	const byName = new Map<string, CapturePlace[]>();
	for (const [pokemonName, generationId, region, places] of encounters) {
		const held = byName.get(pokemonName) ?? [];
		byName.set(pokemonName, held);
		for (const place of places) {
			const [name, method = null, tradeFor = null] = typeof place === "string" ? [place] : place;
			held.push({ name, generationId, region, method, tradeFor });
		}
	}
	return byName;
}

// In the pack's order: game by game, level-up by level, the rest by name.
function learnsetMoves(learnsets: readonly PackLearnset[]): MoveEntry[] {
	return learnsets.flatMap(([, versionGroup, methods]) =>
		Object.entries(methods).flatMap(([learnMethod, moves]) =>
			moves.map((move): MoveEntry => {
				const [levelLearnedAt, name] = typeof move === "string" ? [0, move] : move;
				return { name, levelLearnedAt, learnMethod, versionGroup };
			}),
		),
	);
}

// The fields PackChainNode leaves out when empty.
const EMPTY_CHAIN_FIELDS: Omit<EvolutionNode, "id" | "dexNumber" | "name" | "varietyName" | "children"> = {
	formLabel: null,
	minLevel: null,
	trigger: null,
	item: null,
	minHappiness: null,
	timeOfDay: null,
	heldItem: null,
	minBeauty: null,
	relativePhysicalStats: null,
	location: null,
	knownMove: null,
	partySpecies: null,
	gender: null,
	tradeSpecies: null,
	needsOverworldRain: false,
	turnUpsideDown: false,
	region: null,
	minDamageTaken: null,
	usedMove: null,
	minMoveCount: null,
	minSteps: null,
	knownMoveType: null,
	minAffection: null,
	partyType: null,
	needsMultiplayer: false,
	allowedNatures: [],
	chancePercent: null,
};

function evolutionNode({ children = [], ...fields }: PackChainNode): EvolutionNode {
	return { ...EMPTY_CHAIN_FIELDS, ...fields, children: children.map(evolutionNode) };
}

// Facade the UI talks to: "give me row/entry data for id X". Pokémon data comes
// from the Data pack: synchronous, so nothing that shows it waits or fails.
// Images come from memory, the store, then the network.
export class PokedexRepository {
	private tableRows: PokedexTableRow[] | null = null;
	private capturePlaces: Map<string, CapturePlace[]> | null = null;
	// Each made from its parts of the pack when first asked for.
	private screensById: Map<number, PokedexTableRow> | null = null;
	private formsByName: Map<string, PackForms> | null = null;
	private chainsById: Map<number, PackChain> | null = null;
	private movesByName: Map<string, PackMoveDetail> | null = null;
	private abilitiesByName: Map<string, PackAbility> | null = null;
	private itemsByName: Map<string, PackItem> | null = null;
	private imageMemCache: ImageMemory;
	// One download per image, shared by everything that asks while it runs.
	private imageInFlight = new Map<string, Promise<string>>();

	constructor(
		private client: PokeApiClient,
		private cache: CacheStore,
		private pack: PackRecords,
		options: { objectUrls?: ObjectUrls; imageBudgetBytes?: number } = {},
	) {
		this.imageMemCache = new ImageMemory(
			options.objectUrls ?? browserObjectUrls,
			options.imageBudgetBytes ?? IMAGE_MEMORY_BUDGET_BYTES,
		);
	}

	// Every browse row, in the table's order: by dex number, a regional form
	// after its base Pokémon. All generations; the caller filters. The same
	// array and row objects on every ask, so scopeToActiveGen's per-row memo
	// serves every open leaf, and nothing may change them in place.
	getTableRows(): readonly PokedexTableRow[] {
		this.tableRows ??= this.pack.records("rows").map((row) => ({
			...row,
			encounterLocationsAllGens: this.capturePlacesOf(row.pokemonName),
		}));
		return this.tableRows;
	}

	private capturePlacesOf(pokemonName: string): CapturePlace[] {
		this.capturePlaces ??= capturePlacesByName(this.pack.records("encounters"));
		return this.capturePlaces.get(pokemonName) ?? [];
	}

	// The row fields of any Pokémon with a detail screen: a browse row, or a form
	// that has none (Lycanroc Midnight), which only an evolution card opens.
	private screenRowOf(id: number): PokedexTableRow | undefined {
		this.screensById ??= byKey(
			[...this.getTableRows(), ...this.pack.records("rowlessForms").map((row) => ({ ...row, encounterLocationsAllGens: [] }))],
			(row) => row.id,
		);
		return this.screensById.get(id);
	}

	// Everything a detail screen shows of a Pokémon but its images, whatever
	// generations are enabled. null only for an id the pack has nothing of: every
	// browse row and Chain member (CONTEXT.md) has an entry.
	getEntry(id: number): PokedexEntry | null {
		const row = this.screenRowOf(id);
		if (!row) return null;
		const { pokemonName } = row;
		this.formsByName ??= byKey(this.pack.records("forms"), (forms) => forms.pokemonName);
		const forms = this.formsByName.get(pokemonName);
		const chain = this.chainOf(id);
		if (!forms || !chain) throw new Error(`The Data pack has no forms or evolution chain for ${pokemonName}`);
		const evolutionChain = evolutionNode(chain[1]);
		return {
			...row,
			flavorTexts: this.pack.recordsNamed("flavorTexts", pokemonName)[0]?.[1] ?? {},
			eggGroups: forms.eggGroups,
			genderRate: forms.genderRate,
			moves: learnsetMoves(this.pack.recordsNamed("learnsets", pokemonName)),
			evolutionChain,
			chainMembers: this.chainMembers(evolutionChain),
			megaForms: forms.megaForms,
			gigantamaxForms: forms.gigantamaxForms,
			hasRow: !this.pack.records("rowlessForms").some((form) => form.id === id),
		};
	}

	private chainOf(id: number): PackChain | undefined {
		this.chainsById ??= new Map(this.pack.records("chains").flatMap((chain) => chain[0].map((usedBy) => [usedBy, chain] as const)));
		return this.chainsById.get(id);
	}

	private chainMembers(root: EvolutionNode): Record<number, ChainMember> {
		return Object.fromEntries(
			collectChainIds(root).map((id): [number, ChainMember] => {
				const row = this.screenRowOf(id);
				if (!row) throw new Error(`The Data pack has no record of chain member ${id}`);
				return [id, { typesAllGens: row.typesAllGens }];
			}),
		);
	}

	// A Pokémon's learnset in every game with a move tab (MOVE_VERSION_GROUPS), as
	// its entry has it: the Team screen checks a member's moves against its
	// team's game with it. null for an id the pack has nothing of.
	getLearnset(id: number): MoveEntry[] | null {
		const row = this.screenRowOf(id);
		return row ? learnsetMoves(this.pack.recordsNamed("learnsets", row.pokemonName)) : null;
	}

	// A Pokémon's evolution chain scoped to its own variety (a regional form
	// follows its own branch), as its entry has it: the Team screen's
	// evolution-line strip (utils/evolutionStrip.ts) reads it. null for an id the
	// pack has nothing of.
	getEvolutionChain(id: number): EvolutionNode | null {
		const chain = this.chainOf(id);
		return chain ? evolutionNode(chain[1]) : null;
	}

	// By PokeAPI name. Throws for a name the pack lacks: it has a record for
	// every move of a learnset (committed-pack.test.ts) and of the move names.
	getMoveDetails(name: string): MoveDetail {
		this.movesByName ??= byKey(this.pack.records("moves"), (move) => move.name);
		const move = this.movesByName.get(name);
		if (!move) throw new Error(`The Data pack has no move ${name}`);
		return move;
	}

	// null where PokeAPI has no English text, or no such ability.
	getAbilityDescription(name: string): string | null {
		this.abilitiesByName ??= byKey(this.pack.records("abilities"), (ability) => ability.name);
		return this.abilitiesByName.get(name)?.description ?? null;
	}

	// The same for an item held in the wild.
	getItemDescription(name: string): string | null {
		this.itemsByName ??= byKey(this.pack.records("items"), (item) => item.name);
		return this.itemsByName.get(name)?.description ?? null;
	}

	// A Pokémon's sprite by its PokeAPI id (a regional form's own included), for
	// whatever draws it (Sprite.svelte, the detail portrait): no row or entry
	// carries one. The URL follows from the id: the pack's builder checks that
	// for every row and chain member. Rejects when the sprite can't load;
	// nothing remembers the failure, so the next ask tries again.
	getSprite(id: number): Promise<string> {
		return this.holdImage(imageUrl(id, "sprite"), imagePath(id, "sprite"), false);
	}

	// The sprite's URL when memory already holds it, else null: synchronous, so
	// a sprite seen before is drawn in the frame its row is.
	heldSprite(id: number): string | null {
		return this.imageMemCache.get(imagePath(id, "sprite")) ?? null;
	}

	// A held item's image (CONTEXT.md "Team member"), by its PokeAPI item
	// name: PokeAPI's `sprites.default` on /item/{name} is this URL, so no item
	// record is fetched first. Resident, as sprites are: a picker row or chip
	// keeps its URL while it is drawn, and every image together is under 1 MB
	// (388 measured 2026-12-15). Rejects when it can't load (offline on a cold
	// cache); nothing remembers the failure, so the next ask tries again.
	getItemImage(name: string): Promise<string> {
		return this.holdImage(itemImageUrl(name), itemImagePath(name), false);
	}

	// One held image: memory, then the store, then the network, written through
	// to both. A sprite or item image stays resident (see ImageMemory): Sprite.svelte and the detail portrait
	// keep a sprite's URL for as long as they are drawn. A `budgeted` one is only
	// held by the detail screen showing it, and goes in the byte-bounded LRU. A
	// clear forgets a path without revoking its URL (ADR-0028), so a view still
	// showing it keeps loading it.
	private async holdImage(url: string, relPath: string, budgeted: boolean): Promise<string> {
		const mem = this.imageMemCache.get(relPath);
		if (mem) return mem;
		const pending = this.imageInFlight.get(relPath);
		if (pending) {
			// Asked for again (a row scrolled back to): ahead of what was asked
			// for since. Does nothing while the store is still being read.
			this.client.renewImageRequest(url);
			return pending;
		}

		const load = (async (): Promise<string> => {
			const cached = await this.cache.readBinary(relPath);
			if (cached) return this.imageMemCache.put(relPath, cached, budgeted);
			const buffer = await this.client.fetchImageBinary(url);
			await this.cache.writeBinary(relPath, buffer);
			// Made from the buffer in hand, not re-read from the store.
			return this.imageMemCache.put(relPath, buffer, budgeted);
		})();

		this.imageInFlight.set(relPath, load);
		try {
			return await load;
		} finally {
			this.imageInFlight.delete(relPath);
		}
	}

	// The cache path behind an image URL this repository handed out, or null
	// once it has been evicted or cleared. imageBounds' contentScale memo keys
	// on it: a blob URL is new each time an evicted image is read back, while
	// its path is stable.
	imagePathOf(url: string): string | null {
		return this.imageMemCache.pathOf(url);
	}

	// A Pokémon's large images in `render`. Never rejects: one that can't load is
	// null, and the next ask tries it again.
	//
	// `render` (from spriteStyle) is which large render to load: only that one,
	// never both. It is an argument, not repository state, so a request made
	// before a style switch keeps the render it asked for and its caller can tell
	// the answer is stale.
	async getLargeImages(id: number, render: PortraitRender): Promise<LargeImages> {
		const { artwork, shiny, shinyArtwork } = await this.holdImages(id, id, largeImageSuffixes(render));
		return { artworkDataUri: artwork, shinyDataUri: shiny, shinyArtworkDataUri: shinyArtwork };
	}

	// A Mega or Gigantamax form's images, its sprite among them, on the same
	// terms. Asked for when the form is selected; nothing keeps the answer past
	// that, since the LRU may revoke its URLs.
	async getFormImages(form: Pick<MegaForm | GigantamaxForm, "key" | "id">, render: PortraitRender): Promise<PortraitImageSource> {
		const { sprite, artwork, shiny, shinyArtwork } = await this.holdImages(form.key, form.id, ["sprite", ...largeImageSuffixes(render)]);
		return { spriteDataUri: sprite, artworkDataUri: artwork, shinyDataUri: shiny, shinyArtworkDataUri: shinyArtwork };
	}

	// Stored under `key` (a form's name, else the id); the URLs follow from `id`
	// but for the pack's exceptions, where null is an image PokeAPI lacks and
	// nobody asks for. Each image fails on its own, to null.
	private async holdImages(key: number | string, id: number, suffixes: readonly ImageSuffix[]): Promise<ImageBundle> {
		const bundle: ImageBundle = { sprite: null, artwork: null, shiny: null, shinyArtwork: null };
		const { imageExceptions } = this.pack;
		await Promise.all(
			suffixes.map(async (suffix) => {
				const relPath = imagePath(key, suffix);
				const url = relPath in imageExceptions ? imageExceptions[relPath] : imageUrl(id, suffix);
				if (url) bundle[imageField(suffix)] = await this.holdImage(url, relPath, suffix !== "sprite").catch(() => null);
			}),
		);
		return bundle;
	}

	// At each start: deletes the PokeAPI records that versions before 0.7.0
	// stored beside the images, which nothing reads now. Every stored image's key
	// ends in .png, and no record's does. No "done" flag: with none left this only
	// lists the keys, and records an older version writes later go at the next
	// start of this one. Rejects when it fails, leaving the rest to the next start.
	async removeOldRecords(): Promise<void> {
		const old = (await this.cache.keys()).filter((key) => !key.endsWith(".png"));
		await this.cache.remove(old);
	}

	// Settings page's "Clear images": the images in memory and the store go
	// together, since a later read is served from memory without writing the store
	// again — clearing the store alone would leave it empty for the rest of the
	// session. A download already in flight when this runs isn't cancelled
	// (emptying the in-flight map only stops new callers joining it), so it can
	// still write its file afterwards. It revokes no image URL (ADR-0028): open
	// views keep showing what they were handed.
	async clearAll(): Promise<void> {
		this.imageMemCache.forgetAll();
		this.imageInFlight.clear();
		await this.cache.clear();
	}

	// The plugin's unload: revokes every image URL this repository made, the
	// ones a clear forgot included (ADR-0028). No view is open by then.
	dispose(): void {
		this.imageMemCache.dispose();
	}
}
