import { mapWithConcurrency } from "../utils/concurrency";
import type { CacheStore } from "./CacheStore";
import type { PackRecords } from "./DataPack";
import { browserObjectUrls, IMAGE_MEMORY_BUDGET_BYTES, ImageMemory, type ObjectUrls } from "./ImageMemory";
import {
	gigantamaxFormPath,
	imagePath,
	type ImageSuffix,
	itemImagePath,
	megaFormPath,
	pokemonFormPath,
	pokemonPath,
	speciesPath,
} from "./cachePaths";
import {
	type ImageBundle,
	type ImageSources,
	imageRequests,
	imageUrl,
	itemImageUrl,
	largeImageSuffixes,
	type PortraitRender,
} from "./imageSet";
import {
	canonicalizeEvolutionChain,
	collectChainIds,
	englishShortEffect,
	idFromUrl,
	evolutionChainPredatesDefaults,
	normalizeEvolutionChainForViewed,
	resolveEvolutionVarietyIds,
	normalizeMoveDetail,
	normalizeMoves,
	storedMovesAreStale,
	resolveRegionalFormSuffix,
	toChainMember,
	toEntry,
	toGigantamaxFormDetail,
	toMegaFormDetail,
	toStoredPokemon,
	trimFlavorTextEntries,
	withFormFlavorTexts,
} from "./normalize";
import type { CapturePlace, PackEncounters } from "./packParts";
import { PokeApiClient } from "./PokeApiClient";
import type {
	ChainMember,
	EvolutionNode,
	GigantamaxFormDetail,
	MegaFormDetail,
	MoveDetail,
	MoveEntry,
	PokedexEntry,
	PokedexTableRow,
	RawEvolutionChain,
	RawPokemonForm,
	RawPokemon,
	RawSpecies,
	StoredPokemon,
} from "./types";

// Outer dispatch concurrency for getMoveDetailsForMoves, which is all
// network-bound work — the real PokeAPI-friendly cap is enforced at the HTTP
// call site itself (see PokeApiClient's NETWORK_CONCURRENCY), this just bounds
// how many callers pile up waiting on its queues at once.
const FETCH_CONCURRENCY = 10;

export type EntryExtras = Pick<PokedexEntry, "artworkDataUri" | "shinyDataUri" | "shinyArtworkDataUri" | "evolutionChain">;

// The extras stage of the Entry load on its own (loadEntryExtras): what a
// Sprite style switch re-runs.
export interface EntryExtrasOptions {
	isCancelled?: () => boolean;
	onExtras?: (extras: EntryExtras) => void;
	onChainMembers?: (members: Record<number, ChainMember>) => void;
}

export interface EntryLoadOptions extends EntryExtrasOptions {
	// Read when the extras stage starts (see loadEntry).
	render: () => PortraitRender;
	// Checked, besides isCancelled, before each extras-stage callback: a
	// caller can drop the extras stage (a newer render asked for) while the
	// move pool keeps landing.
	isExtrasCancelled?: () => boolean;
	onCore?: (core: PokedexEntry) => void;
	onMove?: (name: string, detail: MoveDetail) => void;
}

// What mega-forms/ and gigantamax-forms/ store for a variety: the parts of its
// /pokemon/{key} response a detail is built from, with the PokeAPI image
// source URLs (stable) in place of the images (see fetchVarietyForm).
type VarietyFormSource = Pick<
	RawPokemon,
	"types" | "abilities" | "stats" | "past_stats" | "past_types" | "past_abilities"
> & {
	sprites: ImageSources;
};

// Whether a cached record has PokeAPI's three lists of older values, which one
// refetch brings together. Presence, not content: most pokemon never changed,
// and their lists are empty.
function hasPastValues(record: object): boolean {
	return "past_stats" in record && "past_types" in record && "past_abilities" in record;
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

function toVarietyFormSource(pokemon: RawPokemon): VarietyFormSource {
	const { front_default, front_shiny, other } = pokemon.sprites;
	return {
		types: pokemon.types,
		abilities: pokemon.abilities,
		stats: pokemon.stats,
		past_stats: pokemon.past_stats,
		past_types: pokemon.past_types,
		past_abilities: pokemon.past_abilities,
		sprites: {
			front_default,
			front_shiny,
			other: { "official-artwork": other?.["official-artwork"], home: other?.home ?? null },
		},
	};
}

// `home` is null, not absent, when a form has no HOME render: a record
// written before the HOME style (no `home` key) is refetched once, or the
// HOME style would show its artwork forever. Gigantamax records share the shape
// and so the check, though nothing reads their past values.
function isVarietyFormSource(value: unknown): value is VarietyFormSource {
	if (typeof value !== "object" || value === null || !("sprites" in value) || !hasPastValues(value)) return false;
	const other = (value as VarietyFormSource).sprites.other;
	return other !== undefined && "home" in other;
}

// Facade the UI talks to: "give me row/entry data for id X". Browse rows come
// from the Data pack; details and teams still read PokeAPI's records, from the
// cache or live.
export class PokedexRepository {
	private tableRows: PokedexTableRow[] | null = null;
	private capturePlaces: Map<string, CapturePlace[]> | null = null;
	// Session-lifetime in-memory layer on top of the CacheStore, so a Pokémon
	// opened again isn't read and parsed from disk again. Keyed by PokeAPI's
	// numeric pokemon id, regional forms included (Alolan Rattata is 10091): one
	// key per pokemon.
	private pokemonMemCache = new Map<number, StoredPokemon>();
	private speciesMemCache = new Map<number, RawSpecies>();
	private evolutionChainMemCache = new Map<string, RawEvolutionChain>();
	private imageMemCache: ImageMemory;
	// Wrapped in the same { description } shape the disk cache stores (see
	// getAbilityDescription) so getOrFetch's mem/disk/return type lines up as
	// one T throughout — a bare `string | null` would make a cached null
	// indistinguishable from "not fetched yet" via Map.get, which is exactly
	// why getOrFetch's own presence check uses .has() instead.
	private abilityDescriptionMemCache = new Map<string, { description: string | null }>();
	private itemDescriptionMemCache = new Map<string, { description: string | null }>();
	private moveDetailMemCache = new Map<string, MoveDetail>();
	// Image-free records (see VarietyFormSource): the detail itself is rebuilt
	// per call so its image URLs are always live ones.
	private megaFormMemCache = new Map<string, VarietyFormSource>();
	private gigantamaxFormMemCache = new Map<string, VarietyFormSource>();
	// A regional form's own Pokédex text, keyed by its pokemon-form name.
	private formFlavorTextMemCache = new Map<string, RawPokemonForm>();
	// In-flight dedup for getOrFetch, keyed by disk cache path (globally
	// unique across every entity type). Without this, two concurrent callers
	// for the same not-yet-mem-cached key (e.g. two detail-screen loads in
	// quick succession from prev/next nav, both wanting move "tackle") each
	// pay their own disk read or network fetch instead of sharing one.
	private inFlight = new Map<string, Promise<unknown>>();
	// Same dedup, separate map: holdImage isn't built on getOrFetch (see
	// getOrFetch's comment), so it needs its own in-flight tracking keyed by
	// relPath instead of cachePath.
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

	// Shared shape behind every getOrFetch* method below: check the
	// session-lifetime mem cache, fall back to disk (running `migrate` on
	// what's found there — e.g. self-healing an older untrimmed shape —
	// which persists back to disk only when it actually produced a
	// different value than what was read), and only then hit the network,
	// writing the fresh result through to both disk and mem cache.
	//
	// `.has()`/`.get()!` (not a truthy check on the mem value) because a
	// cached value isn't always truthy — getAbilityDescription's `{
	// description: null }` is a real, valid cached result, not "not fetched
	// yet".
	//
	// `isStale`, unlike `migrate`, can't be self-healed by transforming the
	// cached value — it's for a field that genuinely isn't derivable from
	// what's already on disk (e.g. getMoveDetails' `description`, added after
	// plenty of moves were already cached without it) and needs a real
	// network refetch, not a local transform. Trimming-only widenings (see
	// getOrFetchSpecies' flavor-text comment) still rely on the settings
	// "Clear cache" button instead — this is only worth the extra refetch
	// when leaving it stale would silently blank out an entire feature for
	// every already-cached item, not just narrow an edge case.
	//
	// holdImage isn't built on this shell — it caches a binary asset, not a
	// JSON value, holds it in the byte-bounded ImageMemory and can renew a
	// waiting download, different enough that forcing it into this shape would
	// cost more clarity than it'd save.
	private async getOrFetch<K, T>(
		memCache: Map<K, T>,
		key: K,
		cachePath: string,
		fetch: () => Promise<T>,
		migrate?: (cached: T) => T,
		isStale?: (cached: T) => boolean,
	): Promise<T> {
		if (memCache.has(key)) return memCache.get(key)!;
		const pending = this.inFlight.get(cachePath) as Promise<T> | undefined;
		if (pending) return pending;

		const load = (async (): Promise<T> => {
			const cached = await this.cache.readJson<T>(cachePath);
			if (cached && !isStale?.(cached)) {
				const value = migrate ? migrate(cached) : cached;
				if (value !== cached) await this.cache.writeJson(cachePath, value);
				memCache.set(key, value);
				return value;
			}
			const fresh = await fetch();
			await this.cache.writeJson(cachePath, fresh);
			memCache.set(key, fresh);
			return fresh;
		})();

		this.inFlight.set(cachePath, load);
		try {
			return await load;
		} finally {
			this.inFlight.delete(cachePath);
		}
	}

	private async fetchStoredPokemon(id: number): Promise<StoredPokemon> {
		// See toStoredPokemon: moves cut to the version groups shown and the
		// three fields read, before the record is written or held in memory.
		return toStoredPokemon(await this.client.fetchPokemon(id));
	}
	// held_items, the past_* lists and the version groups moves were cut to are
	// all data a cached record can lack and no local transform can supply
	// (unlike a trim-down, see getOrFetchSpecies' flavor-text comment), so any
	// means a refetch: a missing list would otherwise crash on undefined, and a version
	// group added since (legends-za, champions) would show an empty tab for
	// every cached pokemon. A record still in PokeAPI's move shape predates the
	// marker and is refetched the same way.
	private pokemonIsStale(cached: StoredPokemon): boolean {
		return !("held_items" in cached) || !hasPastValues(cached) || storedMovesAreStale(cached);
	}

	private async getOrFetchPokemon(id: number): Promise<StoredPokemon> {
		return this.getOrFetch(
			this.pokemonMemCache,
			id,
			pokemonPath(id),
			() => this.fetchStoredPokemon(id),
			undefined,
			(cached) => this.pokemonIsStale(cached),
		);
	}

	// Every pokemon record carries its own species reference (name + URL) —
	// resolving the species id from *that* rather than assuming it equals
	// the pokemon's own id is what lets every call site below work
	// uniformly for both a default variety (where they're numerically the
	// same anyway) and a regional-form variety (where they're not: Alolan
	// Rattata's own id is 10091, but its species is still #19).
	private speciesIdFromPokemon(pokemon: StoredPokemon): number {
		const match = pokemon.species.url.match(/\/(\d+)\/?$/);
		return match ? Number(match[1]) : pokemon.id;
	}

	private async getOrFetchSpecies(id: number): Promise<RawSpecies> {
		return this.getOrFetch(
			this.speciesMemCache,
			id,
			speciesPath(id),
			async () => {
				const fresh = await this.client.fetchSpecies(id);
				return { ...fresh, flavor_text_entries: trimFlavorTextEntries(fresh.flavor_text_entries) };
			},
			// Self-heals a cache written before trimFlavorTextEntries existed (a
			// full, untrimmed flavor_text_entries array) the same way
			// getOrFetchPokemon does for moves. Only ever shrinks, so a cache
			// written under an older/smaller FLAVOR_TEXT_VERSION_GROUPS (e.g.
			// before the Ruby/Sapphire tab existed) won't regain the trimmed-
			// away versions this way — that needs the settings "Clear cache"
			// button, the same manual step any other trimmed-field widening
			// would need, rather than a forced refetch here that would turn
			// every already-cached species into a slow reload.
			(cached) => {
				const trimmedFlavorText = trimFlavorTextEntries(cached.flavor_text_entries);
				return trimmedFlavorText.length !== cached.flavor_text_entries.length
					? { ...cached, flavor_text_entries: trimmedFlavorText }
					: cached;
			},
		);
	}

	// A regional form's own Pokédex text, trimmed like a species' on the way
	// in. Only a regional row asks (formFlavorTexts), so one fetch per form,
	// once; the base row shares its species' text and needs none.
	private async getOrFetchFormFlavorText(formName: string): Promise<RawPokemonForm> {
		return this.getOrFetch(this.formFlavorTextMemCache, formName, pokemonFormPath(formName), async () => {
			const fresh = await this.client.fetchPokemonForm(formName);
			return { flavor_text_entries: trimFlavorTextEntries(fresh.flavor_text_entries) };
		});
	}

	// The entry's Pokédex text: a regional row (Alolan Rattata) reads its form's
	// own text where PokeAPI has it (withFormFlavorTexts), every other row its
	// species'. A failed form fetch is not an error: the species' text stands,
	// as it did before form text was read.
	private async flavorTextsFor(pokemon: StoredPokemon, species: RawSpecies, speciesTexts: Record<string, string>) {
		if (resolveRegionalFormSuffix(pokemon, species) === undefined) return speciesTexts;
		try {
			const form = await this.getOrFetchFormFlavorText(pokemon.name);
			return withFormFlavorTexts(speciesTexts, form.flavor_text_entries);
		} catch {
			return speciesTexts;
		}
	}

	private async getOrFetchEvolutionChain(url: string): Promise<RawEvolutionChain> {
		const chainId = url.match(/\/(\d+)\/?$/)?.[1] ?? "unknown";
		return this.getOrFetch(
			this.evolutionChainMemCache,
			chainId,
			`evolution-chain/${chainId}.json`,
			async () => canonicalizeEvolutionChain(await this.client.fetchEvolutionChain(url)),
			// Heals a chain cached in PokeAPI's renamed format (see
			// RawEvolutionChainLink.evolution_details.required_pokemon_form).
			canonicalizeEvolutionChain,
			evolutionChainPredatesDefaults,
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

	// Abilities repeat heavily across species (e.g. "levitate", "intimidate"),
	// so this is cached by ability name rather than per-Pokemon — fetched once
	// total across an entire browsing session, not once per entry. Called
	// lazily on hover from the detail view, not prefetched with the rest of
	// an entry's extras.
	async getAbilityDescription(name: string): Promise<string | null> {
		const result = await this.getOrFetch(
			this.abilityDescriptionMemCache,
			name,
			`abilities/${name}.json`,
			async () => {
				const fresh = await this.client.fetchAbility(name);
				return { description: englishShortEffect(fresh) };
			},
		);
		return result.description;
	}

	// Wild held items repeat across species (e.g. "oran-berry") the same way
	// abilities do — cached by item name, fetched lazily on hover from the
	// detail view's held-item line, same shape/caching approach as
	// getAbilityDescription above.
	async getItemDescription(name: string): Promise<string | null> {
		const result = await this.getOrFetch(
			this.itemDescriptionMemCache,
			name,
			`items/${name}.json`,
			async () => {
				const fresh = await this.client.fetchItem(name);
				return { description: englishShortEffect(fresh) };
			},
		);
		return result.description;
	}

	// Moves repeat even more heavily than abilities across species (e.g.
	// almost every Pokemon learns Tackle or Growl) — cached by move name for
	// the same reason. Unlike getAbilityDescription, a fetch failure here
	// isn't swallowed to null (there's no legitimate "empty" result for a
	// move's type/power/accuracy/PP) — it's left to reject so
	// getMoveDetailsForMoves' per-item error handling (via mapWithConcurrency)
	// can tell "failed" apart from "successfully has no power" (status moves).
	//
	// isStale refetches a move cached before `description` (the move-name hover
	// tooltip), or `category` and `pastValues` (added together in #41, so one
	// refetch fills both), existed — see getOrFetch's comment on why this one
	// gets a real refetch instead of the usual migrate-in-place/Clear-cache
	// pattern.
	async getMoveDetails(name: string): Promise<MoveDetail> {
		return this.getOrFetch(
			this.moveDetailMemCache,
			name,
			`moves/${name}.json`,
			async () => normalizeMoveDetail(await this.client.fetchMove(name)),
			undefined,
			(cached) => !("description" in cached && "category" in cached && "pastValues" in cached),
		);
	}

	// Fetches details for a whole movepool at FETCH_CONCURRENCY, reporting
	// each through `onResult` as it settles rather than blocking on the
	// slowest one — the detail view's move table can have 15-40+ rows, and
	// showing rows progressively as their data arrives beats a single long
	// wait. A move that fails to fetch is silently skipped (its row just
	// keeps showing the "…" loading placeholder) rather than surfaced as an
	// error — consistent with how a dropped shiny-sprite fetch elsewhere in
	// this repository doesn't take down the rest of the entry.
	async getMoveDetailsForMoves(
		names: string[],
		onResult: (name: string, detail: MoveDetail) => void,
	): Promise<void> {
		const uniqueNames = [...new Set(names)];
		await mapWithConcurrency(uniqueNames, FETCH_CONCURRENCY, (name) => this.getMoveDetails(name), (result) => {
			if ("value" in result) onResult(uniqueNames[result.index], result.value);
		});
	}

	// Shared by getMegaForm/getGigantamaxForm below: one JSON fetch with four
	// image fetches, a different shape than getOrFetch's single-value cache (see
	// ADR-0002 for why this doesn't reuse getOrFetch itself) — but that
	// combined shape IS identical between Mega and Gigantamax, differing only
	// in which mem cache and disk-path prefix each uses. No image rejects
	// (fetchImages), so a form whose source loaded never rejects on an
	// image; each caller builds its own detail from the source and images.
	//
	// What is cached (mem and store) is the image-free VarietyFormSource, and
	// the four images are resolved on every call: a cached image URL is a
	// blob URL, dead once the LRU evicts it or the session ends. The images
	// themselves are mem/store hits after the first call. A record in the
	// pre-blob shape (image URIs inside, no `sprites`) is stale and refetched;
	// a field added to VarietyFormSource later extends isVarietyFormSource.
	private async fetchVarietyForm(
		varietyKey: string,
		memCache: Map<string, VarietyFormSource>,
		cachePathFor: (varietyKey: string) => string,
		render: PortraitRender,
	): Promise<{ source: VarietyFormSource; images: ImageBundle }> {
		const source = await this.getOrFetchVarietyFormSource(varietyKey, memCache, cachePathFor(varietyKey));
		return { source, images: await this.fetchImages(varietyKey, source.sprites, ["sprite", ...largeImageSuffixes(render)]) };
	}

	// A plain single-value cache once the images are split off, so it rides
	// getOrFetch; the shape check is its isStale.
	private async getOrFetchVarietyFormSource(
		varietyKey: string,
		memCache: Map<string, VarietyFormSource>,
		cachePath: string,
	): Promise<VarietyFormSource> {
		return this.getOrFetch(
			memCache,
			varietyKey,
			cachePath,
			async () => toVarietyFormSource(await this.client.fetchPokemon(varietyKey)),
			undefined,
			(cached) => !isVarietyFormSource(cached),
		);
	}

	// Mega forms are rare (97 Mega and 34 Gigantamax varieties across 1,025
	// species, counted 2026-11) and only ever needed when a user actually
	// clicks that species' Mega tab — fetched here on the click rather than
	// during the Entry load (loadEntry), as ability/item descriptions are.
	// `varietyKey` (e.g. "charizard-mega-x") is a PokeAPI pokemon name, never a
	// numeric id, so it can't collide with the `pokemon/{id}.json` cache
	// getOrFetchPokemon uses.
	//
	// `render` (from spriteStyle, like every large-image read below) is which
	// large render to load: only that one, never both. It is an argument, not
	// repository state, so a request made before a style switch keeps the
	// render it asked for and its caller can tell the answer is stale.
	async getMegaForm(varietyKey: string, render: PortraitRender): Promise<MegaFormDetail> {
		const { source, images } = await this.fetchVarietyForm(varietyKey, this.megaFormMemCache, megaFormPath, render);
		return toMegaFormDetail(source, images);
	}

	// Same lazy fetch-on-click shape as getMegaForm. Cached separately from
	// mega-forms/ since a variety name is never shared between the two (a
	// species' Gigantamax key always ends "-gmax", Mega always
	// "-mega"/"-mega-x/-y"). Only the images go into the detail: Gigantamax
	// changes no types/abilities/stats (verified live comparing Gengar vs.
	// gengar-gmax).
	async getGigantamaxForm(varietyKey: string, render: PortraitRender): Promise<GigantamaxFormDetail> {
		const { images } = await this.fetchVarietyForm(varietyKey, this.gigantamaxFormMemCache, gigantamaxFormPath, render);
		return toGigantamaxFormDetail(images);
	}

	// The requested members of a Pokemon's image set (see imageSet.ts for the
	// suffix -> sprites-field table), held as blob URLs. Every image is caught
	// independently and resolves to null on failure — a dropped connection on
	// just the shiny sprite shouldn't take the rest down. Suffixes not
	// requested stay null.
	private async fetchImages(
		key: number | string,
		sprites: ImageSources,
		suffixes: readonly ImageSuffix[],
	): Promise<ImageBundle> {
		const bundle: ImageBundle = { sprite: null, artwork: null, shiny: null, shinyArtwork: null };
		await Promise.all(
			imageRequests(key, sprites, suffixes).map(async ({ field, url, suffix, relPath }) => {
				if (url) bundle[field] = await this.holdImage(url, relPath, suffix !== "sprite").catch(() => null);
			}),
		);
		return bundle;
	}

	// Settings page's "Clear cache": the mem layer and the store go together,
	// since a later read is served from mem without writing the store again —
	// clearing the store alone would leave it empty for the rest of the session.
	// A fetch already in flight when this runs isn't cancelled (emptying the
	// in-flight maps only stops new callers joining it), so it can still write
	// its file afterwards. It revokes no image URL (ADR-0028): open views keep
	// showing what they were handed.
	async clearAll(): Promise<void> {
		this.pokemonMemCache.clear();
		this.speciesMemCache.clear();
		this.formFlavorTextMemCache.clear();
		this.evolutionChainMemCache.clear();
		this.imageMemCache.forgetAll();
		this.abilityDescriptionMemCache.clear();
		this.itemDescriptionMemCache.clear();
		this.moveDetailMemCache.clear();
		this.megaFormMemCache.clear();
		this.gigantamaxFormMemCache.clear();
		this.inFlight.clear();
		this.imageInFlight.clear();
		await this.cache.clear();
	}

	// The plugin's unload: revokes every image URL this repository made, the
	// ones a clear forgot included (ADR-0028). No view is open by then.
	dispose(): void {
		this.imageMemCache.dispose();
	}

	// The detail-open plan (CONTEXT.md, "Entry load"): everything opening one
	// Pokemon's detail screen loads, in order. Core first (renders at once),
	// then the move pool and the extras side by side, then the chain members
	// the extras' evolution chain names. DetailLoadState.load runs it. No image
	// rejects, and every JSON goes through getOrFetch, so an entry opened once
	// opens again with no request (DetailLoadState.test.ts pins it). The entry's
	// own sprite is not part of the plan: the portrait asks for it (getSprite).
	//
	// "render" is read when the extras stage starts, so a Sprite style switch
	// that lands before the core does is honoured. "isCancelled" is checked
	// before every callback and every next stage, "isExtrasCancelled" also
	// before the extras stage's; a move or chain member that fails is skipped
	// (getMoveDetailsForMoves, entryChainMembers), and a core failure rejects.
	// Resolves once every stage, moves included, has settled.
	async loadEntry(id: number, options: EntryLoadOptions): Promise<void> {
		const { isCancelled } = options;
		const live = () => !isCancelled?.();
		const core = await this.entryCore(id);
		if (!live()) return;
		options.onCore?.(core);
		if (!live()) return;
		const render = options.render();
		await Promise.all([
			this.getMoveDetailsForMoves(core.moves.map((m) => m.name), (name, detail) => {
				if (live()) options.onMove?.(name, detail);
			}),
			this.loadEntryExtras(id, render, {
				isCancelled: () => !live() || (options.isExtrasCancelled?.() ?? false),
				onExtras: options.onExtras,
				onChainMembers: options.onChainMembers,
			}),
		]);
	}

	// The Entry load's extras stage: the large images in `render`, the
	// evolution chain, then the chain's members. loadEntry runs it after the
	// core; a Sprite style switch runs it alone (DetailLoadState.setRender), so
	// the two cannot drift apart. "isCancelled" is checked before each
	// callback and before the chain members are asked for. Once the core has
	// landed it does not reject through the client: images and the chain
	// fail to null, a member to empty types, and pokemon/species are
	// already in memory.
	async loadEntryExtras(id: number, render: PortraitRender, options: EntryExtrasOptions): Promise<void> {
		const { isCancelled } = options;
		const live = () => !isCancelled?.();
		const extras = await this.entryExtras(id, render);
		if (!live()) return;
		options.onExtras?.(extras);
		if (!extras.evolutionChain || !live()) return;
		const members = await this.entryChainMembers(collectChainIds(extras.evolutionChain));
		if (live()) options.onChainMembers?.(members);
	}

	// What the detail screen needs to open: the pokemon and species records, a
	// regional form's own text, and the capture places its browse row shows. No
	// image, so none can keep the screen from opening. See entryExtras for the
	// parts that land after it (evolution chain, official artwork, shiny).
	private async entryCore(id: number): Promise<PokedexEntry> {
		const pokemon = await this.getOrFetchPokemon(id);
		const species = await this.getOrFetchSpecies(this.speciesIdFromPokemon(pokemon));
		const entry = toEntry(pokemon, species, null, { artwork: null, shiny: null, shinyArtwork: null });
		return {
			...entry,
			encounterLocationsAllGens: this.capturePlacesOf(pokemon.name),
			flavorTexts: await this.flavorTextsFor(pokemon, species, entry.flavorTexts),
		};
	}

	private async entryExtras(id: number, render: PortraitRender): Promise<EntryExtras> {
		const pokemon = await this.getOrFetchPokemon(id);
		const species = await this.getOrFetchSpecies(this.speciesIdFromPokemon(pokemon));
		// Non-fatal: the detail view still renders without it.
		const evolutionChain = await this.scopedEvolutionChain(id, pokemon, species).catch(() => null);

		// Each caught independently (fetchImages) — a dropped connection on just
		// the shiny sprite, say, shouldn't take the artwork (or the rest of
		// the already-rendered core view) down with it.
		const { artwork, shiny, shinyArtwork } = await this.fetchImages(id, pokemon.sprites, largeImageSuffixes(render));
		return { artworkDataUri: artwork, shinyDataUri: shiny, shinyArtworkDataUri: shinyArtwork, evolutionChain };
	}

	// A Pokémon's learnset in every game the cache keeps (MOVE_VERSION_GROUPS),
	// as the detail screen's move table reads it: the Team screen checks a
	// member's moves against its team's game with it. null when the pokemon
	// record can't load, so nothing is flagged.
	async getLearnset(id: number): Promise<MoveEntry[] | null> {
		try {
			return normalizeMoves((await this.getOrFetchPokemon(id)).moves);
		} catch {
			return null;
		}
	}

	// A Pokémon's evolution chain scoped to its own variety (a regional form
	// follows its own branch) with variety ids resolved: the chain the detail
	// screen draws, without its images or members. The Team screen's
	// evolution-line strip (utils/evolutionStrip.ts) reads it. null
	// when anything fails, so a card simply has no strip.
	async getScopedEvolutionChain(id: number): Promise<EvolutionNode | null> {
		try {
			const pokemon = await this.getOrFetchPokemon(id);
			const species = await this.getOrFetchSpecies(this.speciesIdFromPokemon(pokemon));
			return await this.scopedEvolutionChain(id, pokemon, species);
		} catch {
			return null;
		}
	}

	private async scopedEvolutionChain(id: number, pokemon: StoredPokemon, species: RawSpecies): Promise<EvolutionNode> {
		const rawChain = await this.getOrFetchEvolutionChain(species.evolution_chain.url);
		// Which regional variety (if any) the chain is scoped to is worked
		// out inside normalizeEvolutionChainForViewed — see its comment.
		return await resolveEvolutionVarietyIds(
			normalizeEvolutionChainForViewed(rawChain.chain, {
				id,
				pokemonName: pokemon.name,
				speciesName: species.name,
			}),
			// From the species' own variety list, so a cosmetic form name
			// ("vivillon-polar", no pokemon of its own) is a miss rather than a
			// 404 fetch.
			async (dexNumber) =>
				(await this.getOrFetchSpecies(dexNumber)).varieties.flatMap((v) => {
					const varietyId = idFromUrl(v.pokemon.url);
					return varietyId > 0 ? [{ name: v.pokemon.name, id: varietyId }] : [];
				}),
		);
	}

	// The types of the evolution-chain partners shown alongside the currently
	// viewed entry (see EvolutionTree/EvolutionChain), without their sprites:
	// each card asks for its own (getSprite), so none can hold up the badges.
	// Skips species entirely, unlike the Entry load's core
	// (entryCore): the name already comes free from the evolution-chain response
	// itself (see normalizeEvolutionChain). Each id resolves independently to
	// empty types on failure rather than rejecting the whole set — a dropped
	// connection on one partner shouldn't blank out the others.
	private async entryChainMembers(ids: number[]): Promise<Record<number, ChainMember>> {
		const pairs = await Promise.all(
			ids.map(async (id): Promise<readonly [number, ChainMember]> => {
				try {
					return [id, toChainMember(await this.getOrFetchPokemon(id))];
				} catch {
					return [id, { typesAllGens: { current: [], past: [] } }];
				}
			}),
		);
		return Object.fromEntries(pairs);
	}
}
