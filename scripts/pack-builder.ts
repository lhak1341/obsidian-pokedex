// Builds the Data pack (CONTEXT.md): PokeAPI records and the current pack in,
// new parts and a summary out, or a refusal. No I/O: build-pack.ts downloads,
// reads and writes. Which moves, abilities, items and types: named-records.ts,
// held-items.ts and type-chart.ts.

import { alternateForm, handKeptLabel } from "./alternate-forms";
import { itemImagePath } from "../src/data/cachePaths";
import { collectChainIds } from "../src/data/chainIds";
import { GENERATIONS } from "../src/data/constants";
import { imageUrl, itemImageUrl } from "../src/data/imageSet";
import { SHARED_ABILITY_KEYS } from "../src/data/nameKeys";
import type {
	CapturePlace,
	ImageExceptions,
	PackAbility,
	PackChain,
	PackChainNode,
	PackEncounters,
	PackForms,
	PackItem,
	PackLearnset,
	PackMoveDetail,
	PackParts,
	PackPlace,
	PackRow,
} from "../src/data/packParts";
import type { EvolutionNode, MoveEntry } from "../src/data/types";
import { capturePlaces, regionsByArea, type RawEncounter, type RawLocation } from "./capture-places";
import { HAND_KEPT_ITEMS, keptItems, oneItemPerName, type RawHeldItem, type RawItemCategory, toHoldableItem } from "./held-items";
import { ALL_IMAGE_SUFFIXES, imageRequests, type ImageSources } from "./image-sources";
import { byName, englishName, gameMoves, moveRows, type RawAbilityName, type RawName, sharedKeys } from "./named-records";
import {
	alternateFormIds,
	canonicalizeEvolutionChain,
	chainOfAlternateForm,
	deriveGigantamaxForms,
	deriveMegaForms,
	deriveRegionalForms,
	englishShortEffect,
	extractFlavorTexts,
	idFromUrl,
	normalizeDatedAbilities,
	normalizeDatedStats,
	normalizeDatedTypes,
	normalizeEvolutionChainForViewed,
	normalizeMoveDetail,
	normalizeMoves,
	resolveEvolutionVarietyIds,
	resolveRegionalFormSuffix,
	toPackRow,
	withFormFlavorTexts,
} from "./normalize";
import { type CurrentPack, type PackContents, type PartSummary, summarizePack } from "./pack-summary";
import type {
	NamedApiResource,
	RawAbility,
	RawEvolutionChain,
	RawEvolutionChainLink,
	RawMove,
	RawPokemon,
	RawPokemonForm,
	RawSpecies,
} from "./pokeapi-types";
import { battleTypes, type RawType, typeChartEras } from "./type-chart";

// A PokeAPI record by its path below /api/v2/ ("pokemon/1/encounters"), or
// undefined when there is no file for it.
export type ReadRecord = (path: string) => unknown;

export type BuildResult =
	| ({ ok: true; summary: PartSummary[] } & PackContents)
	// `missing` are the record paths the build needed and didn't get. Some are
	// only known once others are read (a species names its forms), so a build
	// with those added can name more; the other two are only judged once
	// nothing is missing. `disappeared` and `sharedKeys` start with the part.
	| { ok: false; missing: string[]; disappeared: string[]; sharedKeys: string[] };

type FormPokemon = RawPokemon & { forms: NamedApiResource[] };
type RawPackItem = RawHeldItem & { sprites: { default: string | null } };

// One detail screen's records: a browse row's (a species' default Pokémon, a
// regional form or an alternate form), or those of a Chain member without one.
interface Entry {
	pokemon: FormPokemon;
	species: RawSpecies;
	// The species' whole chain, or an alternate form's part of it, with the form
	// that part starts at (chainOfAlternateForm).
	chain: RawEvolutionChainLink;
	startsAt: string | null;
}

export async function buildPack(
	read: ReadRecord,
	current: CurrentPack,
	{ allowRemovals }: { allowRemovals: boolean },
): Promise<BuildResult> {
	const missing = new Set<string>();
	const need = <T>(path: string): T | undefined => {
		const record = read(path);
		if (record === undefined) missing.add(path);
		return record as T | undefined;
	};
	// A list without `results` throws rather than reading as an empty one.
	const list = (kind: string): NamedApiResource[] => {
		const record = need<{ results: NamedApiResource[] }>(kind);
		return record ? [...record.results] : [];
	};
	const needAll = <T>(kind: string, resources: readonly NamedApiResource[]): T[] =>
		resources.map((r) => need<T>(`${kind}/${idFromUrl(r.url)}`)).filter((record) => record !== undefined);

	const chains = new Map<number, { raw: RawEvolutionChain; whole: RawEvolutionChainLink } | undefined>();
	const chainOf = (species: RawSpecies, pokemonName: string): Pick<Entry, "chain" | "startsAt"> | undefined => {
		const id = idFromUrl(species.evolution_chain.url);
		if (!chains.has(id)) {
			const raw = need<RawEvolutionChain>(`evolution-chain/${id}`);
			chains.set(id, raw && { raw, whole: canonicalizeEvolutionChain(raw).chain });
		}
		const chain = chains.get(id);
		if (!chain) return undefined;
		if (!alternateForm(pokemonName)) return { chain: chain.whole, startsAt: null };
		const { raw, startsAt } = chainOfAlternateForm(chain.raw, species.name, pokemonName);
		return { chain: canonicalizeEvolutionChain(raw).chain, startsAt };
	};

	const imageExceptions: ImageExceptions = {};
	const checkImages = (key: number | string, id: number, sprites: ImageSources, suffixes = ALL_IMAGE_SUFFIXES) => {
		for (const { suffix, url, relPath } of imageRequests(key, sprites, suffixes)) {
			if (url !== imageUrl(id, suffix)) imageExceptions[relPath] = url;
		}
	};

	const regions = regionsByArea(needAll<RawLocation>("location", list("location")));

	const lastDex = GENERATIONS[GENERATIONS.length - 1].end;
	const entries: Entry[] = [];
	const encounters: PackEncounters[] = [];
	const speciesById = new Map<number, RawSpecies>();
	const dexIds = list("pokemon-species").map((s) => idFromUrl(s.url)).filter((id) => id >= 1 && id <= lastDex);
	for (const id of dexIds.sort((a, b) => a - b)) {
		const species = need<RawSpecies>(`pokemon-species/${id}`);
		const base = need<FormPokemon>(`pokemon/${id}`);
		// Base Pokémon only: a regional or alternate form's row has no capture places.
		const places = need<RawEncounter[]>(`pokemon/${id}/encounters`);
		if (base && places) encounters.push(...groupPlaces(base.name, capturePlaces(places, regions)));
		if (!species) continue;
		speciesById.set(id, species);
		const formIds = [...deriveRegionalForms(species).map((f) => f.id), ...alternateFormIds(species)].sort((a, b) => a - b);
		for (const raw of [base, ...formIds.map((form) => need<FormPokemon>(`pokemon/${form}`))]) {
			const chain = raw && chainOf(species, raw.name);
			if (!chain) continue;
			checkImages(raw.id, raw.id, raw.sprites);
			entries.push({ pokemon: raw, species, ...chain });
		}
	}

	const chainsShown = await Promise.all(entries.map((entry) => shownChain(entry, speciesById)));
	const rowIds = new Set(entries.map((e) => e.pokemon.id));
	const rowlessIds = new Set(chainsShown.flatMap((root) => collectChainIds(root)).filter((id) => !rowIds.has(id)));
	const rowless = [...rowlessIds].sort((a, b) => a - b).flatMap((id): Entry[] => {
		const raw = need<FormPokemon>(`pokemon/${id}`);
		const species = [...speciesById.values()].find((s) => s.varieties.some((v) => idFromUrl(v.pokemon.url) === id));
		const chain = raw && species && chainOf(species, raw.name);
		if (!chain) {
			// With every file there, a member of no species up to the last dex number.
			if (missing.size === 0) throw new Error(`Pokémon ${id} is in an evolution chain but in no species`);
			return [];
		}
		checkImages(id, id, raw.sprites);
		return [{ pokemon: raw, species, ...chain }];
	});
	const screens = [...entries, ...rowless];

	const rows = entries.map(rowOf);
	// Labelled as their evolution cards are, so a card and its screen agree.
	const cardLabels = new Map(chainsShown.flatMap(formLabels));
	const rowlessForms = rowless.map((entry): PackRow => ({ ...rowOf(entry), formLabel: cardLabels.get(entry.pokemon.id) ?? null }));
	const learnsets = screens.flatMap(({ pokemon }) => groupMoves(pokemon.name, normalizeMoves(pokemon.moves)));

	const flavorTexts = screens.map(({ pokemon, species }): PackParts["flavorTexts"][number] => {
		const texts = extractFlavorTexts(species);
		if (resolveRegionalFormSuffix(pokemon, species) === undefined && !alternateForm(pokemon.name)) return [pokemon.name, texts];
		const form = pokemon.forms.find((f) => f.name === pokemon.name);
		if (!form) throw new Error(`${pokemon.name} has no pokemon-form of its own name`);
		const own = need<RawPokemonForm>(`pokemon-form/${idFromUrl(form.url)}`);
		return [pokemon.name, own ? withFormFlavorTexts(texts, own.flavor_text_entries) : texts];
	});

	const varietyForms = (forms: { key: string; label: string }[], species: RawSpecies) =>
		forms.flatMap((form) => {
			const id = idFromUrl(species.varieties.find((v) => v.pokemon.name === form.key)?.pokemon.url ?? "");
			const pokemon = need<RawPokemon>(`pokemon/${id}`);
			if (!pokemon) return [];
			checkImages(form.key, id, pokemon.sprites);
			return [{ form: { ...form, id }, pokemon }];
		});
	const forms = screens.map(({ pokemon, species }): PackForms => ({
		pokemonName: pokemon.name,
		eggGroups: species.egg_groups.map((g) => g.name),
		genderRate: species.gender_rate,
		megaForms: varietyForms(deriveMegaForms(pokemon, species), species).map(({ form, pokemon: mega }) => ({
			...form,
			typesAllGens: normalizeDatedTypes(mega),
			abilitiesAllGens: normalizeDatedAbilities(mega),
			statsAllGens: normalizeDatedStats(mega, "base_stat"),
		})),
		gigantamaxForms: varietyForms(deriveGigantamaxForms(pokemon, species), species).map(({ form }) => form),
	}));

	const packChains = groupChains(screens, [...chainsShown, ...(await Promise.all(rowless.map((entry) => shownChain(entry, speciesById))))]);

	const rawMoves = needAll<RawMove & RawName>("move", gameMoves(list("move")));
	const rawAbilities = needAll<RawAbility & RawAbilityName>("ability", list("ability"));
	const rawTypes = needAll<RawType>("type", battleTypes(list("type")));

	const itemList = list("item");
	const itemsNamed = (name: string): NamedApiResource[] => {
		const found = itemList.filter((i) => i.name === name);
		if (found.length === 0 && !missing.has("item")) throw new Error(`PokeAPI lists no item ${name}`);
		return found;
	};
	const categoryList = list("item-category");
	const categories = needAll<RawItemCategory>("item-category", categoryList);
	const allCategories = categories.length === categoryList.length && !missing.has("item-category");
	const holdable = allCategories ? new Set([...keptItems(categories).map((i) => i.name), ...Object.keys(HAND_KEPT_ITEMS)]) : new Set<string>();
	const wild = [...rows, ...rowlessForms].flatMap((r) => r.heldItemsAllGens.map((i) => i.name));
	const rawItems = needAll<RawPackItem>("item", [...new Set([...holdable, ...wild])].flatMap(itemsNamed));

	if (missing.size > 0) return { ok: false, missing: [...missing], disappeared: [], sharedKeys: [] };

	const moves = toPackMoves(rawMoves);
	const abilities = rawAbilities.filter((a) => a.is_main_series).map(toPackAbility).sort((a, b) => byName(a.name, b.name));
	const itemRecords = [...oneItemPerName(rawItems).values()];
	const items = itemRecords.map((item) => toPackItem(item, holdable.has(item.name))).sort((a, b) => byName(a.name, b.name));
	for (const { name, sprites } of itemRecords) {
		if (sprites.default !== itemImageUrl(name)) imageExceptions[itemImagePath(name)] = sprites.default;
	}
	const parts: PackParts = { rows, rowlessForms, encounters, learnsets, flavorTexts, chains: packChains, forms, moves, abilities, items, typeChart: typeChartEras(rawTypes) };

	const shared = [
		...sharedKeys(moves.map((m) => [m.name, [m.label, ...(m.oldNames ?? [])]])).map((key) => `moves: ${key}`),
		...sharedKeys(abilities.map((a) => [a.name, [a.label]]), SHARED_ABILITY_KEYS).map((key) => `abilities: ${key}`),
		...sharedKeys(items.map((i) => [i.name, [i.label]])).map((key) => `items: ${key}`),
	];
	if (shared.length > 0) return { ok: false, missing: [], disappeared: [], sharedKeys: shared };

	const disappeared = [
		...gone("rows", current.rows, rows, (r) => r.pokemonName),
		// One that gained a row is still there.
		...gone("rowlessForms", current.rowlessForms, [...rowlessForms, ...rows], (r) => r.pokemonName),
		...gone("moves", current.moves, moves, (m) => m.name),
		...gone("abilities", current.abilities, abilities, (a) => a.name),
		...gone("items", current.items, items, (i) => i.name),
		...noLongerHoldable(current.items, items),
	];
	if (disappeared.length > 0 && !allowRemovals) return { ok: false, missing: [], disappeared, sharedKeys: [] };

	return { ok: true, parts, imageExceptions, summary: summarizePack(current, { parts, imageExceptions }) };
}

function gone<T>(part: keyof PackParts, before: readonly T[] = [], after: readonly T[], nameOf: (record: T) => string): string[] {
	const kept = new Set(after.map(nameOf));
	return before.map(nameOf).filter((name) => !kept.has(name)).map((name) => `${part}: ${name}`);
}

// A wild held item that leaves its kept category keeps its record, but the Team
// screen would no longer have it.
function noLongerHoldable(before: readonly PackItem[] = [], after: readonly PackItem[]): string[] {
	const wildOnly = new Set(after.filter((i) => !i.holdable).map((i) => i.name));
	return before.filter((i) => i.holdable && wildOnly.has(i.name)).map((i) => `items: ${i.name}, as one a Team member can hold`);
}

const rowOf = ({ pokemon, species, chain }: Entry): PackRow => toPackRow(pokemon, species, chain);

function toPackPlace({ name, method, tradeFor }: CapturePlace): PackPlace {
	if (method === null) return name;
	return tradeFor === null ? [name, method] : [name, method, tradeFor];
}

function groupPlaces(pokemonName: string, places: CapturePlace[]): PackEncounters[] {
	const groups = new Map<string, PackEncounters>();
	for (const place of places) {
		const { generationId, region } = place;
		const key = `${generationId}:${region}`;
		const group: PackEncounters = groups.get(key) ?? [pokemonName, generationId, region, []];
		groups.set(key, group);
		group[3].push(toPackPlace(place));
	}
	return [...groups.values()];
}

// normalizeMoves' order: level-up by level, then the rest by name.
function groupMoves(pokemonName: string, moves: readonly MoveEntry[]): PackLearnset[] {
	const groups = new Map<string, PackLearnset>();
	for (const { name, versionGroup, learnMethod, levelLearnedAt } of moves) {
		const group: PackLearnset = groups.get(versionGroup) ?? [pokemonName, versionGroup, {}];
		groups.set(versionGroup, group);
		(group[2][learnMethod] ??= []).push(levelLearnedAt === 0 ? name : [levelLearnedAt, name]);
	}
	return [...groups.values()];
}

// An entry's evolution chain, scoped to its own form as its detail screen shows it.
async function shownChain({ pokemon, species, chain, startsAt }: Entry, speciesById: ReadonlyMap<number, RawSpecies>): Promise<EvolutionNode> {
	const varieties = (dexNumber: number) =>
		(speciesById.get(dexNumber)?.varieties ?? []).map((v) => ({ name: v.pokemon.name, id: idFromUrl(v.pokemon.url) })).filter((v) => v.id > 0);
	const root = await resolveEvolutionVarietyIds(
		normalizeEvolutionChainForViewed(chain, { id: pokemon.id, pokemonName: pokemon.name, speciesName: species.name }),
		(dexNumber) => Promise.resolve(varieties(dexNumber)),
	);
	// The root has its species' default id: the part of a chain an alternate form
	// starts is that form's.
	const start = varieties(root.dexNumber).find((v) => v.name === startsAt);
	return withHandKeptLabels(start ? { ...root, id: start.id } : root, (node) => varieties(node.dexNumber).find((v) => v.id === node.id)?.name);
}

// Each member the chain left unlabelled, named as its row is: siblings label each
// other (labelSiblingVarieties), but a lone card has none to do it (Small
// Pumpkaboo, Chest Gimmighoul).
function withHandKeptLabels(node: EvolutionNode, nameOf: (node: EvolutionNode) => string | undefined): EvolutionNode {
	const name = nameOf(node);
	const label = node.formLabel ?? (name === undefined ? null : handKeptLabel(name));
	return { ...node, formLabel: label, children: node.children.map((child) => withHandKeptLabels(child, nameOf)) };
}

const formLabels = (node: EvolutionNode): [id: number, label: string | null][] => [[node.id, node.formLabel], ...node.children.flatMap(formLabels)];

// Each chain once, with the ids of the entries that show it: `roots` is the
// entries' chains, in their order.
function groupChains(entries: readonly Entry[], roots: readonly EvolutionNode[]): PackChain[] {
	const byChain = new Map<string, PackChain>();
	for (const [i, { pokemon }] of entries.entries()) {
		const node = withoutEmptyFields(roots[i]);
		const key = JSON.stringify(node);
		const same = byChain.get(key);
		if (same) same[0].push(pokemon.id);
		else byChain.set(key, [[pokemon.id], node]);
	}
	return [...byChain.values()].map(([usedBy, chain]): PackChain => [usedBy.sort((a, b) => a - b), chain]);
}

function withoutEmptyFields({ children, ...fields }: EvolutionNode): PackChainNode {
	const isEmpty = (value: unknown) => value === null || value === false || (Array.isArray(value) && value.length === 0);
	const kept = Object.fromEntries(Object.entries(fields).filter(([, value]) => !isEmpty(value))) as unknown as PackChainNode;
	return children.length > 0 ? { ...kept, children: children.map(withoutEmptyFields) } : kept;
}

function toPackMoves(records: readonly (RawMove & RawName)[]): PackMoveDetail[] {
	const details = new Map(records.map((record) => [record.name, record]));
	return moveRows(records).flatMap(([name, [label, ...oldNames]]) => {
		const raw = details.get(name);
		return raw ? [{ name, label, ...(oldNames.length > 0 && { oldNames }), ...normalizeMoveDetail(raw) }] : [];
	});
}

function toPackAbility(record: RawAbility & RawAbilityName): PackAbility {
	return { name: record.name, label: englishName(record), description: englishShortEffect(record) };
}

function toPackItem(record: RawPackItem, isHoldable: boolean): PackItem {
	const item = { name: record.name, label: englishName(record), description: englishShortEffect(record) };
	return isHoldable ? { ...item, holdable: toHoldableItem(record) } : item;
}

export function serializePart(records: readonly unknown[]): string {
	return records.map((record) => `${JSON.stringify(record)}\n`).join("");
}

export function parsePart<T>(text: string): T[] {
	return text.split("\n").filter((line) => line !== "").map((line) => JSON.parse(line) as T);
}
