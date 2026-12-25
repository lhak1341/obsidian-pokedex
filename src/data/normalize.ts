import {
	ENCOUNTER_LOCATIONS,
	EVOLUTION_STAGE_OVERRIDES,
	EVOLUTION_STAGES,
	FLAVOR_TEXT_TABS_BY_GEN,
	FLAVOR_TEXT_VERSION_GROUPS,
	IS_FINAL_EVOLUTION_STAGE,
	MOVE_DESCRIPTION_VERSION_GROUPS,
	MOVE_VERSION_GROUPS,
	REGIONAL_FORMS,
	resolveGenerationId,
	VERSION_TO_GENERATION,
	WRONG_PAST_EV_YIELDS,
} from "./constants";
import type { ImageBundle } from "./imageSet";
import type {
	ChainMember,
	DatedStats,
	DatedTypes,
	DatedAbilities,
	EvolutionNode,
	GigantamaxFormDetail,
	GigantamaxFormSummary,
	MegaFormDetail,
	MegaFormSummary,
	MoveDetail,
	MoveEntry,
	NamedApiResource,
	PokedexEntry,
	PokedexTableRow,
	RawAbility,
	RawEvolutionChain,
	RawEvolutionChainLink,
	RawItem,
	RawMove,
	RawPokemon,
	RawSpecies,
	RegionalForm,
	StatBlock,
	StoredMove,
	StoredPokemon,
} from "./types";

const STAT_KEY_MAP: Record<string, keyof StatBlock> = {
	hp: "hp",
	attack: "attack",
	defense: "defense",
	"special-attack": "specialAttack",
	"special-defense": "specialDefense",
	speed: "speed",
};

// PokeAPI's types/abilities arrive slot-keyed; callers want slot order. Returns
// a copy: StoredPokemon is the object held in PokedexRepository's pokemonMemCache,
// and an in-place .sort would reorder that shared cached array.
export function sortBySlot<T extends { slot: number }>(items: readonly T[]): T[] {
	return [...items].sort((a, b) => a.slot - b.slot);
}

function statValues(rawStats: RawPokemon["stats"], field: "base_stat" | "effort"): Partial<StatBlock> {
	const values: Partial<StatBlock> = {};
	for (const entry of rawStats) {
		const key = STAT_KEY_MAP[entry.stat.name];
		if (key) values[key] = entry[field];
	}
	return values;
}

// A pokemon's base stats ("base_stat") or EVs yielded ("effort"), today's and
// dated. A past 0 is kept: it says the stat yielded nothing then. An entry with
// none of the six stats is dropped, which is Gen 1's "special".
export function normalizeDatedStats(
	pokemon: Pick<RawPokemon, "stats" | "past_stats">,
	field: "base_stat" | "effort",
): DatedStats {
	return {
		current: {
			hp: 0, attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0,
			...statValues(pokemon.stats, field),
		},
		past: pokemon.past_stats
			.map((entry) => ({ throughGen: idFromUrl(entry.generation.url), values: statValues(entry.stats, field) }))
			.filter((entry) => Object.keys(entry.values).length > 0)
			.sort((a, b) => a.throughGen - b.throughGen),
	};
}

// A pokemon's typing, today's and dated. PokeAPI lists each past typing whole.
export function normalizeDatedTypes(pokemon: Pick<RawPokemon, "types" | "past_types">): DatedTypes {
	const names = (types: RawPokemon["types"]) => sortBySlot(types).map((t) => t.type.name);
	return {
		current: names(pokemon.types),
		past: pokemon.past_types
			.map((entry) => ({ throughGen: idFromUrl(entry.generation.url), types: names(entry.types) }))
			.sort((a, b) => a.throughGen - b.throughGen),
	};
}

// A pokemon's abilities, today's and dated. PokeAPI lists a past entry's
// changed slots only, and a null ability for a slot that did not exist then.
export function normalizeDatedAbilities(pokemon: Pick<RawPokemon, "abilities" | "past_abilities">): DatedAbilities {
	return {
		current: sortBySlot(pokemon.abilities).map((a) => ({ slot: a.slot, name: a.ability.name, isHidden: a.is_hidden })),
		past: pokemon.past_abilities
			.map((entry) => ({
				throughGen: idFromUrl(entry.generation.url),
				slots: sortBySlot(entry.abilities).map((a) => ({ slot: a.slot, name: a.ability?.name ?? null, isHidden: a.is_hidden })),
			}))
			.sort((a, b) => a.throughGen - b.throughGen),
	};
}

// A Chain member (CONTEXT.md) from its pokemon record.
export function toChainMember(pokemon: Pick<RawPokemon, "types" | "past_types">): ChainMember {
	return { typesAllGens: normalizeDatedTypes(pokemon) };
}

export function normalizeMoves(
	storedMoves: readonly StoredMove[],
	versionGroups: readonly string[] = MOVE_VERSION_GROUPS,
): MoveEntry[] {
	// Dedupe key includes versionGroup — FRLG and Emerald can teach the same
	// move at *different* levels, and collapsing those into one row hid
	// whichever group's level lost the race (see DetailScreen's version
	// toggle, which needs each group's own entries to filter correctly).
	// This only catches true duplicates: the same move/method/level/group
	// appearing twice raw (e.g. PokeAPI listing a version group more than
	// once for a move).
	const seen = new Set<string>();
	const moves: MoveEntry[] = [];
	for (const entry of storedMoves) {
		for (const [versionGroup, learnMethod, levelLearnedAt] of entry.details) {
			if (!versionGroups.includes(versionGroup)) continue;
			const dedupeKey = `${entry.name}|${learnMethod}|${levelLearnedAt}|${versionGroup}`;
			if (seen.has(dedupeKey)) continue;
			seen.add(dedupeKey);
			moves.push({ name: entry.name, levelLearnedAt, learnMethod, versionGroup });
		}
	}
	// Level-up moves first in learn order, then everything else alphabetically.
	moves.sort((a, b) => {
		if (a.learnMethod === "level-up" && b.learnMethod === "level-up") {
			return a.levelLearnedAt - b.levelLearnedAt;
		}
		if (a.learnMethod === "level-up") return -1;
		if (b.learnMethod === "level-up") return 1;
		return a.name.localeCompare(b.name);
	});
	return moves;
}

// What PokedexRepository caches for a /pokemon response (StoredPokemon): moves
// filtered to the version groups this plugin shows (MOVE_VERSION_GROUPS) and
// reduced to the three fields normalizeMoves reads per version group, as a
// tuple. A projection only: no dedupe, sort or other normalize rule is baked
// into the cache, so changing one never strands old records. After the
// multi-generation work the filter alone still left 14 version groups (~120 KB
// of moves per pokemon, 124 MB over 1,025); the projection is ~17 MB.
export function toStoredPokemon(raw: RawPokemon, versionGroups: readonly string[] = MOVE_VERSION_GROUPS): StoredPokemon {
	const moves: StoredMove[] = [];
	for (const entry of raw.moves) {
		const details: StoredMove["details"] = [];
		for (const d of entry.version_group_details) {
			if (versionGroups.includes(d.version_group.name)) {
				details.push([d.version_group.name, d.move_learn_method.name, d.level_learned_at]);
			}
		}
		if (details.length > 0) moves.push({ name: entry.move.name, details });
	}
	return { ...raw, moves, moveVersionGroups: [...versionGroups] };
}

// Whether a cached record's moves were cut to a narrower set of version
// groups than the tabs now read (a game added since it was written, as
// legends-za and champions were), or predate the marker altogether (a record
// still in PokeAPI's move shape, or toStoredPokemon's first version). Either
// way the missing groups are not on disk, so only a refetch restores them.
export function storedMovesAreStale(
	cached: StoredPokemon | Omit<StoredPokemon, "moveVersionGroups"> | RawPokemon,
	versionGroups: readonly string[] = MOVE_VERSION_GROUPS,
): boolean {
	const kept = "moveVersionGroups" in cached ? cached.moveVersionGroups : undefined;
	return !kept || versionGroups.some((group) => !kept.includes(group));
}

export function normalizeMoveDetail(raw: RawMove): MoveDetail {
	let entry: RawMove["flavor_text_entries"][number] | undefined;
	for (const group of MOVE_DESCRIPTION_VERSION_GROUPS) {
		entry = raw.flavor_text_entries.find((e) => e.language.name === "en" && e.version_group.name === group);
		if (entry) break;
	}
	const description = entry?.flavor_text.replace(/[\n\f\r]+/g, " ").trim() ?? null;
	return {
		type: raw.type.name,
		category: raw.damage_class.name,
		power: zeroAsNone(raw.power),
		accuracy: zeroAsNone(raw.accuracy),
		pp: raw.pp,
		pastValues: raw.past_values.map((past) => ({
			versionGroup: past.version_group.name,
			type: past.type?.name ?? null,
			power: zeroAsNone(past.power),
			accuracy: zeroAsNone(past.accuracy),
			pp: past.pp,
		})),
		description,
	};
}

// PokeAPI writes "no power" or "never misses" as null on most moves and as 0
// on a few (Me First's power before Black/White, Tachyon Cutter's accuracy).
function zeroAsNone(value: number | null): number | null {
	return value === 0 ? null : value;
}

// An ability's or item's hover description; null when PokeAPI has no English one.
export function englishShortEffect(record: Pick<RawAbility | RawItem, "effect_entries">): string | null {
	return record.effect_entries.find((e) => e.language.name === "en")?.short_effect ?? null;
}

// A PokeAPI resource URL's trailing id (".../pokemon/10091/" -> 10091), 0
// when it has none.
export function idFromUrl(url: string): number {
	const match = url.match(/\/(\d+)\/?$/);
	return match ? Number(match[1]) : 0;
}

// An evolution entry's base_form/evolved_form names a variety, but its URL is
// whatever PokeAPI links it to: a `/pokemon/{id}/` URL in the old field, a
// `/pokemon-form/{id}/` one in the renamed `required_pokemon_form`/
// `evolved_pokemon_form` (checked against the live Rattata chain: rattata-alola
// links to pokemon-form/10193, while its pokemon id is 10091 and pokemon 10193
// is Calyrex Ice Rider). A pokemon-form id is a different numbering, so only a
// `/pokemon/` URL gives the id directly. Otherwise the node keeps the species'
// default id as a placeholder plus the variety name, and
// resolveEvolutionVarietyIds swaps in the real id by name.
function varietyIdFromForm(form: NamedApiResource, fallbackId: number): { id: number; varietyName?: string } {
	const match = form.url.match(/\/pokemon\/(\d+)\/?$/);
	return match ? { id: Number(match[1]) } : { id: fallbackId, varietyName: form.name };
}

type EvolutionDetail = RawEvolutionChainLink["evolution_details"][number];

// A suffix this repo models as a regional form ("alola"), else undefined —
// "midnight", "polar" or "small" name a variety but never gate a branch.
function regionalSuffix(formName: string, speciesName: string): string | undefined {
	const suffix = extractFormSuffix(formName, speciesName);
	return suffix !== undefined && suffix in REGIONAL_FORMS ? suffix : undefined;
}

// "rattata-alola" against species name "rattata" -> "alola". undefined if
// varietyName isn't literally "{speciesName}-{suffix}" (e.g. a Mega variety,
// or "raticate-totem-alola" — that one exact-matching against "raticate"
// fails since the real suffix segment is "totem-alola", not one this app
// models, which is exactly the point: this is a strict prefix match, not
// `.endsWith()`, so a Totem variant can never be mistaken for a regional one
// just because its name happens to also end in "-alola").
function extractFormSuffix(varietyName: string, speciesName: string): string | undefined {
	const prefix = `${speciesName}-`;
	return varietyName.startsWith(prefix) ? varietyName.slice(prefix.length) : undefined;
}

// The inverse of deriveRegionalForms below: deriveRegionalForms lists every
// regional variety a species *has*; this asks whether a specific
// already-fetched `pokemon` *is* one of them, and if so which suffix — used
// both by toTableRow (to compute dexNumber/formLabel/generationId) and by
// PokedexRepository when building the `context` passed into
// normalizeEvolutionChain for a regional-form row's own detail page.
export function resolveRegionalFormSuffix(
	pokemon: Pick<RawPokemon, "name">,
	species: Pick<RawSpecies, "name">,
): string | undefined {
	if (pokemon.name === species.name) return undefined;
	const suffix = extractFormSuffix(pokemon.name, species.name);
	return suffix !== undefined && suffix in REGIONAL_FORMS ? suffix : undefined;
}

// Obstagoon/Cursola/Perrserker/Runerigus/Sirfetch'd/Mr. Rime shape: a species
// with no suffixed name of its own (pokemon.name === species.name, so
// resolveRegionalFormSuffix returns undefined for it) that's nonetheless only
// reachable through a specific regional-variant ancestor — Obstagoon only
// evolves from Linoone-Galar, never plain Linoone. Without this, viewing one
// of these species passes no context into normalizeEvolutionChain at all,
// which falls into buildEvolutionNode's contextless "default view" branch —
// exactly the branch built to drop a variant-gated edge as unrelated (see the
// Corsola/Cursola comment below) — so the viewed species' own only edge gets
// dropped from its own detail page. Walks the raw chain for the edge leading
// to `speciesName`: if it's reachable unconditionally (the common case) or
// isn't found at all, returns undefined (no special handling needed); if
// every entry on that edge requires a specific base_form, returns that
// variety's suffix, filtered through REGIONAL_FORMS the same way
// resolveRegionalFormSuffix is, so an unrelated base_form-tagged edge (were
// one to exist) can't be mistaken for a modeled regional variant.
export function inferAncestorFormSuffix(link: RawEvolutionChainLink, speciesName: string): string | undefined {
	for (const child of link.evolves_to) {
		if (child.species.name === speciesName) {
			if (child.evolution_details.some((d) => !d.base_form)) return undefined;
			for (const d of child.evolution_details) {
				if (!d.base_form) continue;
				const suffix = extractFormSuffix(d.base_form.name, link.species.name);
				if (suffix !== undefined && suffix in REGIONAL_FORMS) return suffix;
			}
			return undefined;
		}
		const found = inferAncestorFormSuffix(child, speciesName);
		if (found !== undefined) return found;
	}
	return undefined;
}

function buildEvolutionNode(
	link: RawEvolutionChainLink,
	id: number,
	detail: RawEvolutionChainLink["evolution_details"][number] | undefined,
	formSuffix: string | undefined,
	// Set when `id` is still the species' default id standing in for a
	// variety whose pokemon id the chain didn't give (see varietyIdFromForm).
	varietyName: string | undefined,
	// `formSuffix` on context drives which BRANCH this function walks toward
	// the viewed species (see targetSuffix below) — `ownFormSuffix` is what
	// the viewed node itself displays as its own variety label. These differ
	// exactly in the inferAncestorFormSuffix case above: Obstagoon's context
	// carries formSuffix "galar" (so the Zigzagoon/Linoone ancestors resolve
	// down the Galar branch) but ownFormSuffix undefined (Obstagoon itself
	// isn't a variety — there's no "Galarian Obstagoon" to label it as).
	context?: { formSuffix: string; ownFormSuffix?: string; rootId: number; speciesName: string },
): EvolutionNode {
	// The viewed row's own id/formSuffix only ever belongs on the node whose
	// species actually matches it — the old code stamped it on whichever
	// link normalizeEvolutionChain was first called with (the chain's
	// structural root), which is wrong for any species where the Alolan
	// variety is an evolved stage rather than the base stage (Muk,
	// Exeggutor, Marowak): the root (Grimer/Exeggcute/Cubone) isn't the
	// viewed pokemon at all, so forcing the viewed id onto it produced two
	// chain nodes sharing one id (duplicate sprite, no connector) or a
	// mislabeled node showing the wrong sprite.
	const isViewedNode = context !== undefined && link.species.name === context.speciesName;
	if (isViewedNode) {
		id = context.rootId;
		formSuffix = context.ownFormSuffix;
		varietyName = undefined;
	}

	// The suffix that decides which BRANCH/entry to walk toward is normally
	// the globally viewed one (context.formSuffix), not this node's own
	// possibly still-unresolved `formSuffix` — for a Muk-shaped chain, Grimer
	// doesn't know it's Alolan yet at this point, but still has to pick the
	// edge that leads to Muk-Alola specifically. Falls back to this node's own
	// `formSuffix` when there's no outer context at all: a Mime-Jr-shaped
	// child, having just been placed on its region branch by the pluralization
	// below (see `regionOnlyBranches`), needs to keep walking that SAME region
	// for its own children (Mr. Rime) even though no context object exists for
	// a true default-view walk — `formSuffix` is how that region survives one
	// level of recursion without a context to carry it. formSuffix (mutable)
	// stays this node's own DISPLAY state; targetSuffix (constant) drives edge
	// selection.
	const targetSuffix = context?.formSuffix ?? formSuffix;

	// Which suffixes some sibling of this link's children exclusively claims
	// via an exact base_form-tagged entry — e.g. Yamask's `evolves_to` has
	// both Cofagrigus (plain, no base_form entry at all) and Runerigus
	// (base_form "yamask-galar" only): once Runerigus claims "galar", a
	// Galarian-viewed Yamask must not also fall through to Cofagrigus's
	// unconditional entry, and a plain-viewed Yamask must not fall through to
	// Runerigus's (which has no unconditional entry to fall through on
	// anyway). Empty for the common case (no regional branching at this
	// node at all, e.g. Eevee's many evolutions) — nothing gets dropped then.
	const dedicatedSuffixes = new Set<string>();
	for (const c of link.evolves_to) {
		for (const d of c.evolution_details) {
			if (d.base_form) {
				const s = extractFormSuffix(d.base_form.name, link.species.name);
				if (s !== undefined) dedicatedSuffixes.add(s);
			}
		}
	}

	const children = link.evolves_to.flatMap((child) => {
		// A child that IS the viewed species is matched directly by which
		// entry's own evolved_form or region carries the viewed suffix — not
		// by this (possibly still-unresolved) node's own form, since for
		// Muk-shaped chains this node's own Alolan-ness is exactly what we're
		// trying to learn by looking at this edge. `region` (rather than
		// evolved_form) is how Mime Jr. -> Mr. Mime/Galarian Mr. Mime is
		// disambiguated — Mime Jr. itself has no Galarian variety, so neither
		// entry has a base_form, and only the Galarian entry names a region.
		const isViewedChild = context !== undefined && child.species.name === context.speciesName;
		const viewedDetail = isViewedChild
			? child.evolution_details.find(
					(d) =>
						(!!d.evolved_form && extractFormSuffix(d.evolved_form.name, child.species.name) === targetSuffix) ||
						(!!d.region && d.region.name === targetSuffix),
				)
			: undefined;

		const exactDetail = targetSuffix
			? child.evolution_details.find(
					(d) => !!d.base_form && extractFormSuffix(d.base_form.name, link.species.name) === targetSuffix,
				)
			: undefined;
		const unconditionalDetail = child.evolution_details.find((d) => !d.base_form);

		// Usually exactly one entry describes how to reach this child — the
		// one exception is a true default view (no targetSuffix at all) of a
		// Mime-Jr-shaped bucket: every entry agrees the PARENT carries no
		// variety of its own (no base_form anywhere), so there's nothing to
		// scope by, unlike Zigzagoon/Corsola/Yamask (where the parent itself
		// has a variety, and default view correctly shows only that variety's
		// own evolution). Picking just one there hid a real branch of the
		// family — viewing Mime Jr.'s own page showed no hint it can ever
		// reach Mr. Rime, since the Kanto path is a dead end and the only
		// route to Mr. Rime is through the region-gated Galar entry. Show
		// every distinct outcome (deduped by evolved_form, since redundant
		// entries across old/new version groups for the identical evolution
		// are common; within one outcome the is_default entry wins, so
		// Leafeon reads Leaf Stone, not Diamond/Pearl's Eterna Forest) as a
		// sibling branch instead of arbitrarily dropping the others. Since
		// canonicalizeEvolutionChain leaves only regional base_forms, this is
		// also where a non-regional split lands: Rockruff -> Lycanroc
		// Midday/Midnight/Dusk, one card each.
		let selectedDetails: RawEvolutionChainLink["evolution_details"];
		if (viewedDetail) {
			selectedDetails = [viewedDetail];
		} else if (exactDetail) {
			selectedDetails = [exactDetail];
		} else if (targetSuffix !== undefined && dedicatedSuffixes.has(targetSuffix)) {
			// A sibling exactly owns this suffix; this branch doesn't apply to
			// it even though it has an otherwise-unconditional entry (Yamask
			// viewed as Galarian: Cofagrigus is dropped here).
			return [];
		} else if (targetSuffix === undefined && !child.evolution_details.some((d) => !!d.base_form)) {
			const byOutcome = new Map<string, EvolutionDetail>();
			for (const d of child.evolution_details) {
				const key = d.evolved_form?.name ?? "default";
				const kept = byOutcome.get(key);
				if (!kept || (kept.is_default !== true && d.is_default === true)) byOutcome.set(key, d);
			}
			selectedDetails = [...byOutcome.values()];
		} else if (unconditionalDetail) {
			selectedDetails = [unconditionalDetail];
		} else if (targetSuffix === undefined) {
			// Base/default view, and every entry on this branch requires some
			// specific form we're not viewing (Corsola viewed as base: Cursola
			// is dropped here, fixing a pre-existing bug where this used to
			// fall through to evolution_details[0] regardless).
			return [];
		} else {
			selectedDetails = [child.evolution_details[0]];
		}

		return selectedDetails.map((childDetail) => {
			// This node only finds out it's itself a regional variant by seeing
			// which entry leads to the retained child, since PokeAPI never marks
			// a pre-evolution's own variety on its own link — only the matched
			// entry's base_form names it. Not gated on isViewedChild: a
			// grandparent two-plus hops from the viewed species (Zigzagoon,
			// viewing Obstagoon: Zigzagoon -> Linoone -> Obstagoon) needs this
			// exactly as much as a direct parent (Grimer, viewing Muk) —
			// childDetail only ever reaches here already resolved via
			// viewedDetail/exactDetail/unconditionalDetail, so a base_form on it
			// always describes *this* node's own required variety regardless of
			// how far down the chain the ultimately-viewed species sits. Absent
			// for a Mime-Jr-shaped child (region-only, no base_form): there's
			// genuinely nothing to infer, since Mime Jr. itself has no Galarian
			// variety. Mutates the enclosing `id`/`formSuffix` directly (not a
			// per-iteration copy) — safe even though this runs inside a `.map`
			// over possibly-multiple selectedDetails, since the pluralized-
			// branches case (multiple selectedDetails) only ever occurs when
			// NONE of them carry a base_form (that's the precondition for
			// pluralizing at all — see selectedDetails above), so this block
			// never fires more than once per node regardless of how many
			// children the bucket produces.
			if (!isViewedNode && childDetail?.base_form) {
				const ancestorSuffix = extractFormSuffix(childDetail.base_form.name, link.species.name);
				if (ancestorSuffix !== undefined) {
					formSuffix = ancestorSuffix;
					({ id, varietyName } = varietyIdFromForm(childDetail.base_form, idFromUrl(link.species.url)));
				}
			}

			// The child's own id/form still follows the matched entry's
			// evolved_form when present — resetting to the *default* variety
			// when it's absent, unless the child is itself the viewed species,
			// in which case its id/form are exactly context's regardless: 2 of
			// the currently-modeled Alolan species (Exeggutor, Marowak) have a
			// region-gated, not form-gated, evolution that PokeAPI's
			// evolution_details can't disambiguate at all (both entries are
			// identical, no base_form/evolved_form difference) — this still
			// shows the correct viewed variety for that node itself, it just
			// can't recover the *ancestor's* own variety from that same gap
			// (see the `!isViewedNode &&` guard above). A known, documented
			// half-gap, not a silent bug.
			const child_ = isViewedChild
				? { id: context.rootId }
				: childDetail?.evolved_form
					? varietyIdFromForm(childDetail.evolved_form, idFromUrl(child.species.url))
					: { id: idFromUrl(child.species.url) };
			const childFormSuffix = isViewedChild
				? context.ownFormSuffix
				: childDetail?.evolved_form
					? extractFormSuffix(childDetail.evolved_form.name, child.species.name)
					: undefined;
			return buildEvolutionNode(child, child_.id, childDetail, childFormSuffix, child_.varietyName, context);
		});
	});

	return {
		id,
		...(varietyName !== undefined && { varietyName }),
		dexNumber: idFromUrl(link.species.url),
		name: link.species.name,
		formLabel: formSuffix ? REGIONAL_FORMS[formSuffix]?.label ?? null : null,
		minLevel: detail?.min_level ?? null,
		trigger: detail?.trigger?.name ?? null,
		item: detail?.item?.name ?? null,
		minHappiness: detail?.min_happiness ?? null,
		timeOfDay: detail?.time_of_day || null,
		heldItem: detail?.held_item?.name ?? null,
		minBeauty: detail?.min_beauty ?? null,
		relativePhysicalStats: detail?.relative_physical_stats ?? null,
		location: detail?.location?.name ?? null,
		knownMove: detail?.known_move?.name ?? null,
		partySpecies: detail?.party_species?.name ?? null,
		gender: detail?.gender ?? null,
		tradeSpecies: detail?.trade_species?.name ?? null,
		needsOverworldRain: detail?.needs_overworld_rain ?? false,
		turnUpsideDown: detail?.turn_upside_down ?? false,
		region: detail?.region?.name ?? null,
		minDamageTaken: detail?.min_damage_taken ?? null,
		usedMove: detail?.used_move?.name ?? null,
		minMoveCount: detail?.min_move_count ?? null,
		minSteps: detail?.min_steps ?? null,
		knownMoveType: detail?.known_move_type?.name ?? null,
		minAffection: detail?.min_affection ?? null,
		partyType: detail?.party_type?.name ?? null,
		needsMultiplayer: detail?.needs_multiplayer ?? false,
		allowedNatures: detail?.allowed_natures?.map((n) => n.name) ?? [],
		chancePercent: detail?.condition_expression?.percentage_chance ?? null,
		children,
	};
}

// `context` scopes the whole chain to a specific row's own variety (e.g.
// { formSuffix: "alola", ownFormSuffix: "alola", rootId: 10103, speciesName:
// "vulpix" } when viewing Alolan Vulpix's detail page) — omit it for a
// species' default/base row, which reproduces the original
// (pre-regional-forms) behavior exactly. `formSuffix` and `ownFormSuffix` are
// usually the same value; they diverge for a species like Obstagoon that's
// only reachable via a regional-variant ancestor but isn't itself a named
// variety — see inferAncestorFormSuffix and buildEvolutionNode's own comment
// on the split. `rootId` is passed in rather than derived, since
// PokedexRepository already knows it precisely (it's the same numeric id
// used to fetch whichever row is being viewed) — avoids this function ever
// having to guess a variety's own id. `speciesName` (the row's *base* species
// name, e.g. "muk") is what locates the viewed node within the chain — it's
// not always the chain's structural root, e.g. Muk/Exeggutor/Marowak are all
// evolved stages.
export function normalizeEvolutionChain(
	link: RawEvolutionChainLink,
	context?: { formSuffix: string; ownFormSuffix?: string; rootId: number; speciesName: string },
): EvolutionNode {
	return buildEvolutionNode(link, idFromUrl(link.species.url), undefined, undefined, undefined, context);
}

// A species' varieties as the repository reads them from species.varieties:
// each pokemon's name and id. The default variety's id is the species id.
export interface SpeciesVariety {
	name: string;
	id: number;
}

// Replaces each placeholder id varietyIdFromForm left (a node carrying
// `varietyName`) with that variety's real pokemon id, looked up by name among
// `varietiesOf(dexNumber)`. A miss (or a failed lookup) keeps the species'
// default id: the name is a cosmetic form with no pokemon of its own
// ("vivillon-polar", "alcremie-ruby-cream-...") or the lookup failed, and the
// card then shows the plain form, never an unrelated pokemon.
//
// Siblings that end on the same id are then merged, keeping the first: one
// card per pokemon. The 20 Vivillon patterns or 63 Alcremie decorations all
// land on the species id, while a real variety keeps its own card (Lycanroc
// Midnight, Wormadam Sandy, Meowstic female). The view keys cards by id, so
// this also keeps the keys unique. Siblings left sharing a species are then
// told apart by labelSiblingVarieties.
export async function resolveEvolutionVarietyIds(
	node: EvolutionNode,
	varietiesOf: (dexNumber: number) => Promise<SpeciesVariety[]>,
): Promise<EvolutionNode> {
	const lookup = (dexNumber: number) => varietiesOf(dexNumber).catch((): SpeciesVariety[] => []);
	const resolved = await Promise.all(node.children.map((c) => resolveEvolutionVarietyIds(c, varietiesOf)));
	const children: EvolutionNode[] = [];
	for (const child of resolved) {
		if (!children.some((c) => c.id === child.id)) children.push(child);
	}
	const labelled = await labelSiblingVarieties(children, lookup);
	if (node.varietyName === undefined) return { ...node, children: labelled };
	const { varietyName, ...rest } = node;
	const id = (await lookup(node.dexNumber)).find((v) => v.name === varietyName)?.id ?? node.id;
	return { ...rest, id, children: labelled };
}

// Sibling cards of one species with no regional label read the same ("#745
// Lycanroc" three times), so each takes its variety's own suffix as its
// label: "midday"/"midnight"/"dusk" Lycanroc, "plant"/"sandy"/"trash"
// Wormadam, "low key" Toxtricity (the view capitalizes it, as it does the
// name). A regional label is kept, and a default variety named after its
// species gets none, so Raichu beside Alolan Raichu reads as before. A lone
// card is already distinct: Darmanitan stays "Darmanitan", not "Standard".
async function labelSiblingVarieties(
	children: EvolutionNode[],
	varietiesOf: (dexNumber: number) => Promise<SpeciesVariety[]>,
): Promise<EvolutionNode[]> {
	const shared = new Set(children.map((c) => c.dexNumber).filter((dex, i, all) => all.indexOf(dex) !== i));
	if (shared.size === 0) return children;
	const varieties = new Map(await Promise.all([...shared].map(async (dex) => [dex, await varietiesOf(dex)] as const)));
	return children.map((child) => {
		if (child.formLabel !== null || !shared.has(child.dexNumber)) return child;
		const name = varieties.get(child.dexNumber)?.find((v) => v.id === child.id)?.name;
		const suffix = name === undefined ? undefined : extractFormSuffix(name, child.name);
		return suffix ? { ...child, formLabel: suffix.replace(/-/g, " ") } : child;
	});
}

// The entry PokedexRepository's extras stage (entryExtras) uses: given a species' raw chain
// and the Pokemon actually being viewed (`id` is the row's own numeric fetch
// id; `pokemonName`/`speciesName` are PokeAPI's, e.g. "vulpix-alola" /
// "vulpix"), works out which regional-variant path the chain should be
// walked down and builds the context normalizeEvolutionChain wants. That
// composition is where the Obstagoon/Corsola context-propagation bugs lived:
// the viewed Pokemon's own suffix (resolveRegionalFormSuffix), else the suffix
// of the regional ancestor that gates the viewed species
// (inferAncestorFormSuffix), else no context at all (the default/base view).
// Callers pass only these three facts, so a caller cannot get `formSuffix`
// vs `ownFormSuffix` out of step. normalizeEvolutionChain stays exported for
// its own branch-selection tests.
export function normalizeEvolutionChainForViewed(
	chain: RawEvolutionChainLink,
	viewed: { id: number; pokemonName: string; speciesName: string },
): EvolutionNode {
	const ownFormSuffix = resolveRegionalFormSuffix({ name: viewed.pokemonName }, { name: viewed.speciesName });
	const pathSuffix = ownFormSuffix ?? inferAncestorFormSuffix(chain, viewed.speciesName);
	return normalizeEvolutionChain(
		chain,
		pathSuffix
			? { formSuffix: pathSuffix, ownFormSuffix, rootId: viewed.id, speciesName: viewed.speciesName }
			: undefined,
	);
}

// Flattens an evolution chain tree down to the ids of every member (the
// currently-viewed Pokemon and every branch of its evolution family) — used
// to fetch sprites for the evolution tree display (see
// PokedexRepository.getEntrySprites).
export function collectChainIds(node: EvolutionNode, ids: number[] = []): number[] {
	ids.push(node.id);
	for (const child of node.children) collectChainIds(child, ids);
	return ids;
}

function findEvolutionNode(node: EvolutionNode, id: number): EvolutionNode | null {
	if (node.id === id) return node;
	for (const child of node.children) {
		const found = findEvolutionNode(child, id);
		if (found) return found;
	}
	return null;
}

// Level(s) at which `id` next evolves, read off the matching node's own
// children within the whole-family `root` tree — each child's minLevel
// describes how IT was reached from its parent (see normalizeEvolutionChain),
// not how `id` itself was reached. Empty for a final-stage member, or one
// that only evolves via item/trade (no level threshold to show). Deduped and
// sorted ascending since a branching evolution (e.g. Tyrogue) can have
// several children sharing the same level.
export function nextEvolutionLevels(root: EvolutionNode, id: number): number[] {
	const node = findEvolutionNode(root, id);
	if (!node) return [];
	const levels = node.children
		.map((child) => child.minLevel)
		.filter((level): level is number => level != null);
	return [...new Set(levels)].sort((a, b) => a - b);
}

// Max depth (number of evolution "levels" from the family's root to its
// deepest branch, NOT the count of species in it) of the WHOLE family
// tree — every member of a family reports the same value regardless of
// which stage it itself is (see TRAITS' no-evolution/one-evolution/
// two-plus-evolutions options in utils/quirksAndTraits.ts and PokedexTableRow.evolutionStages).
// Branching width (e.g. Eevee's 8 evolutions) doesn't add depth, only extra
// branches at the same level — Eevee and every Eeveelution alike report
// depth 1.
//
// Deliberately operates on the RAW chain (RawEvolutionChainLink), not a
// normalized EvolutionNode from buildEvolutionNode — that function has to
// pick exactly ONE coherent path to label a specific viewed form (dropping
// every branch that requires a different, unviewed base_form/region), which
// is right for rendering one Pokemon's own evolution card but wrong here:
// walking `evolves_to` directly and counting every distinct child species,
// with no base_form/region branch-selection at all, avoids a real
// undercount buildEvolutionNode's default (no-context) view has for a
// species whose ONLY evolution route is entirely form-gated with no
// unconditional sibling entry to fall back to — e.g. plain Farfetch'd has no
// evolution of its own; only Galarian Farfetch'd evolves into Sirfetch'd,
// gated on a single base_form-only entry (verified live against
// /evolution-chain for Farfetch'd) — buildEvolutionNode's default view
// drops that branch entirely (same "base/default view drops a
// form-exclusive branch" rule Corsola/Cursola relies on), which would
// wrongly report depth 0 for the whole family. Recursing over `evolves_to`
// (distinct child species) rather than `evolution_details` (alternate
// requirement entries for reaching the SAME child, e.g. Meowth-shaped
// dual-entry branches) still counts each real evolution event exactly once.
export function evolutionFamilyDepth(link: RawEvolutionChainLink): number {
	if (link.evolves_to.length === 0) return 0;
	return 1 + Math.max(...link.evolves_to.map(evolutionFamilyDepth));
}

// Copies PokeAPI's renamed evolution_details fields (required_pokemon_form,
// evolved_pokemon_form — see RawEvolutionChainLink) onto the base_form /
// evolved_form names every reader in this file uses. Idempotent, and returns
// the SAME object when no entry needs touching, so getOrFetch's migrate hook
// only rewrites a cached chain that genuinely held new-format data.
//
// Also narrows the forms to what this repo models. Since PokeAPI #1656
// (2026-09) the form fields name any pokemon-form, cosmetic ones included,
// and since #1634 they name the default form too ("eevee" on every Eevee
// entry, so cap Pikachu and Partner Eevee read as unable to evolve). Every
// reader here takes a non-null base_form to mean "only this regional variety
// may take this route", so a default view dropped all of Eevee's
// evolutions, Raichu, Gourgeist (gated per Pumpkaboo size), Wormadam (per
// Burmy cloak), Vivillon (per pattern) and others. So:
// - base_form survives only when it names a regional variety (REGIONAL_FORMS)
//   of the parent: a size, cloak, pattern or Own Tempo Rockruff gates
//   nothing a row here can be.
// - evolved_form is dropped when it names the child's own default form
//   (by name, or a pokemon-form id equal to the species id, as default forms
//   number like their species: lycanroc-midday is pokemon-form 745). Any
//   other evolved_form stays, since it says which variety results
//   (Lycanroc Midnight); resolveEvolutionVarietyIds sorts real varieties
//   from cosmetic ones.
// A chain cached before PokeAPI added is_default (#1558, 2026-06): its
// entries can't say which method current games use, so the repository
// refetches it once rather than labelling Leafeon with an old game's method.
// A chain with no evolutions at all has nothing to judge and never is.
export function evolutionChainPredatesDefaults(raw: RawEvolutionChain): boolean {
	const lacks = (link: RawEvolutionChainLink): boolean =>
		link.evolution_details.some((d) => d.is_default === undefined) || link.evolves_to.some(lacks);
	return lacks(raw.chain);
}

export function canonicalizeEvolutionChain(raw: RawEvolutionChain): RawEvolutionChain {
	let changed = false;
	const isDefaultFormOf = (form: NamedApiResource, link: RawEvolutionChainLink): boolean => {
		if (form.name === link.species.name) return true;
		const formId = idFromUrl(form.url);
		return formId > 0 && formId === idFromUrl(link.species.url);
	};
	const walk = (link: RawEvolutionChainLink, parent: RawEvolutionChainLink | null): RawEvolutionChainLink => {
		const evolution_details = link.evolution_details.map((d) => {
			let baseForm = d.base_form ?? d.required_pokemon_form ?? null;
			let evolvedForm = d.evolved_form ?? d.evolved_pokemon_form ?? null;
			if (baseForm && (!parent || regionalSuffix(baseForm.name, parent.species.name) === undefined)) baseForm = null;
			if (evolvedForm && isDefaultFormOf(evolvedForm, link)) evolvedForm = null;
			if (baseForm === (d.base_form ?? null) && evolvedForm === (d.evolved_form ?? null)) return d;
			changed = true;
			return { ...d, base_form: baseForm, evolved_form: evolvedForm };
		});
		return {
			...link,
			evolution_details,
			evolves_to: link.evolves_to.map((child) => walk(child, link)),
		};
	};
	const chain = walk(raw.chain, null);
	return changed ? { ...raw, chain } : raw;
}

// Per-form version of evolutionFamilyDepth + leaf-ness, for the generator
// (scripts/generate-evolution-stages.ts) to find rows whose species-wide
// EVOLUTION_STAGES / IS_FINAL_EVOLUTION_STAGE entry is wrong for their own
// form. evolutionFamilyDepth deliberately counts every `evolves_to` child
// (so Farfetch'd's family reads 1), which makes plain Kanto Farfetch'd — that
// can never evolve — look like it has an evolution. This walks the same raw
// chain but only follows an `evolution_details` entry a given form can
// actually take: no base_form (open to every form, same reading as
// inferAncestorFormSuffix) or base_form naming exactly that variety. The
// child's variety on the way down is the entry's evolved_form if it has one
// ("persian-alola"), else the child's plain species name.
//
// Returns one row per (species, variety) state visited, keyed by varietyName
// (a RawPokemon.name). evolutionStages keeps the whole-family meaning (edges
// root -> viewed -> deepest descendant on any path through this state), so
// Kanto Mr. Mime (Mime Jr. -> Mr. Mime) is 1 and Galarian Mr. Mime
// (-> Mr. Rime) is 2. A variety this never names (an unmodeled form, or one
// with no gating at all) isn't returned; the caller falls back to the
// species-wide table, which is correct for every ungated row.
export interface FormEvolutionReach {
	speciesName: string;
	varietyName: string;
	evolutionStages: number;
	isFinalStage: boolean;
}

// An entry gated on a form the app doesn't model as regional (Deerling's
// seasons, Shellos' west/east sea, Basculin's white stripe) is treated as
// open to every form — same REGIONAL_FORMS filter inferAncestorFormSuffix
// uses, so those species keep their species-wide table value instead of
// being split into rows that don't exist.
function isRegionalFormGate(baseForm: { name: string }, parentSpeciesName: string): boolean {
	const suffix = extractFormSuffix(baseForm.name, parentSpeciesName);
	return suffix !== undefined && suffix in REGIONAL_FORMS;
}

function reachableEntries(parent: RawEvolutionChainLink, child: RawEvolutionChainLink, parentVariety: string) {
	// A child with no evolution_details at all has nothing gating it.
	if (child.evolution_details.length === 0) return [null];
	return child.evolution_details.filter(
		(d) => !d.base_form || !isRegionalFormGate(d.base_form, parent.species.name) || d.base_form.name === parentVariety,
	);
}

function childVariety(child: RawEvolutionChainLink, entry: RawEvolutionChainLink["evolution_details"][number] | null): string {
	return entry?.evolved_form?.name ?? child.species.name;
}

function reachBelow(node: RawEvolutionChainLink, variety: string): { depth: number; isFinal: boolean } {
	let depth = 0;
	let isFinal = true;
	for (const child of node.evolves_to) {
		for (const entry of reachableEntries(node, child, variety)) {
			isFinal = false;
			depth = Math.max(depth, 1 + reachBelow(child, childVariety(child, entry)).depth);
		}
	}
	return { depth, isFinal };
}

export function evolutionReachByForm(root: RawEvolutionChainLink): FormEvolutionReach[] {
	// One candidate per way of arriving at a (node, variety) state; `ancestors`
	// is the path taken (nearest last), each with the child it descended to.
	interface Ancestor { node: RawEvolutionChainLink; variety: string; via: RawEvolutionChainLink }
	const states = new Map<string, { node: RawEvolutionChainLink; paths: Ancestor[][] }>();
	const visit = (node: RawEvolutionChainLink, variety: string, ancestors: Ancestor[]) => {
		const seen = states.get(variety);
		if (seen) seen.paths.push(ancestors);
		else states.set(variety, { node, paths: [ancestors] });
		for (const child of node.evolves_to) {
			for (const entry of reachableEntries(node, child, variety)) {
				visit(child, childVariety(child, entry), [...ancestors, { node, variety, via: child }]);
			}
		}
	};
	// The root species can itself exist as several varieties (Meowth,
	// Farfetch'd); the only ones that can behave differently are those a
	// child's base_form names.
	const rootVarieties = new Set([root.species.name]);
	for (const child of root.evolves_to) {
		for (const d of child.evolution_details) {
			if (d.base_form && isRegionalFormGate(d.base_form, root.species.name)) rootVarieties.add(d.base_form.name);
		}
	}
	for (const v of rootVarieties) visit(root, v, []);

	return [...states].map(([varietyName, { node, paths }]) => {
		const below = reachBelow(node, varietyName);
		// Whole-family depth in the world this form lives in: the path down to
		// it is fixed (its own ancestors' varieties), but every OTHER branch
		// off that path stays open — so Flapple still counts Applin's
		// Dipplin -> Hydrapple line (2), while Kanto Farfetch'd, whose only
		// route is gated on another form, reads 0.
		let evolutionStages = 0;
		for (const ancestors of paths) {
			let acc = below.depth;
			for (let i = ancestors.length - 1; i >= 0; i--) {
				const { node: a, variety, via } = ancestors[i];
				let best = 1 + acc;
				for (const sibling of a.evolves_to) {
					if (sibling === via) continue;
					for (const entry of reachableEntries(a, sibling, variety)) {
						best = Math.max(best, 1 + reachBelow(sibling, childVariety(sibling, entry)).depth);
					}
				}
				acc = best;
			}
			evolutionStages = Math.max(evolutionStages, acc);
		}
		return { speciesName: node.species.name, varietyName, evolutionStages, isFinalStage: below.isFinal };
	});
}

// Human-readable label for what triggers `node`'s own evolution (e.g. "Lv.
// 16", "Thunder Stone", "Trade (metal-coat)") — used as the method line on
// EvolutionChain's card for this node. Priority-ordered: the base label
// checks minLevel > item > minHappiness > minBeauty > knownMove >
// partySpecies > location > trigger (excluding level-up, which needs no
// label of its own), first match wins. relativePhysicalStats, gender, and
// timeOfDay are independent suffixes layered on top of whichever base label
// (if any) matched. trigger==="trade" && heldItem, and trigger==="trade" &&
// tradeSpecies, are hard overrides — they replace the base label entirely
// rather than layering, since "Trade (item)"/"Trade (for X)" is a more
// complete description than whatever base branch also happened to match
// (e.g. a trade evolution can carry a minHappiness value on some species
// without happiness actually being the real requirement). heldItem and
// tradeSpecies are mutually exclusive in practice (Gen 5's Karrablast/Shelmet
// pair is trade_species-only, no held item).
function capitalize(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

// "low key" -> "Low Key": a form label is lowercase, capitalized by CSS where
// it is a card name, but here it sits inside a plain method label.
function titleCase(words: string): string {
	return words.split(" ").map(capitalize).join(" ");
}

export function describeEvolutionRequirement(node: EvolutionNode): string {
	let base = "";
	if (node.minLevel) base = `Lv. ${node.minLevel}`;
	else if (node.item) base = node.item.replace(/-/g, " ");
	else if (node.minHappiness) base = "Friendship";
	else if (node.minAffection) base = "Affection";
	else if (node.minBeauty) base = "Beauty";
	else if (node.knownMove) base = `Knows ${node.knownMove.replace(/-/g, " ")}`;
	else if (node.partySpecies) base = `${node.partySpecies.replace(/-/g, " ")} in party`;
	else if (node.location) base = node.location.replace(/-/g, " ");
	// Gen 8+: Runerigus's take-damage trigger carries its own threshold
	// (min_damage_taken), worth showing over the generic trigger-name
	// fallback below ("Take damage" alone doesn't say how much).
	else if (node.minDamageTaken) base = `Take ${node.minDamageTaken}+ dmg`;
	// Hisuian Qwilfish -> Overqwil: use a specific move a set number of times
	// (Barb Barrage x20), worth showing over the generic trigger-name fallback
	// below ("strong style move" alone doesn't say which move or how many).
	else if (node.usedMove && node.minMoveCount) {
		base = `${node.usedMove.replace(/-/g, " ")} x${node.minMoveCount}`;
	}
	// Gen 9: Pawmot/Rabsca/Brambleghast's only condition (level-up trigger, no
	// level/item/happiness of its own) — worth showing over the generic
	// trigger-name fallback below, same reasoning as minDamageTaken/usedMove.
	else if (node.minSteps) base = `Walk ${node.minSteps} steps`;
	// Gen 9: two new named triggers with no other condition attached (neither
	// carries a level/item), so the generic trigger.replace(/-/g, " ") fallback
	// below would otherwise show an awkward literal ("three defeated bisharp",
	// "gimmighoul coins") — same "worth a real label" treatment as every other
	// hard-to-read trigger name already gets above.
	else if (node.trigger === "three-defeated-bisharp") base = "Defeat 3 Bisharp";
	else if (node.trigger === "gimmighoul-coins") base = "Full Coin Hoard";
	else if (node.trigger && node.trigger !== "level-up") base = node.trigger.replace(/-/g, " ");

	if (node.relativePhysicalStats === 1) base = base ? `${base} (Atk > Def)` : "Atk > Def";
	else if (node.relativePhysicalStats === -1) base = base ? `${base} (Def > Atk)` : "Def > Atk";
	else if (node.relativePhysicalStats === 0) base = base ? `${base} (Atk = Def)` : "Atk = Def";

	// Sylveon: a Fairy-type move, alongside its friendship. Pancham: a
	// Dark-type Pokemon in the party, alongside its level.
	if (node.knownMoveType) {
		const type = capitalize(node.knownMoveType);
		base = base ? `${base} (${type} move)` : `Knows ${type} move`;
	}
	if (node.partyType) {
		const type = capitalize(node.partyType);
		base = base ? `${base} (${type} type in party)` : `${type} type in party`;
	}

	// Toxtricity: Amped and Low Key are the same level, split by nature. The
	// card's own label (labelSiblingVarieties) names the side.
	if (node.allowedNatures.length > 0) {
		const side = node.formLabel ? `${titleCase(node.formLabel)} nature` : "Certain natures";
		base = base ? `${base} (${side})` : side;
	}
	// Silcoon/Cascoon (50%), Maushold Family of Three (1%): a hidden roll
	// decides, so the same level reads as a chance.
	if (node.chancePercent !== null) {
		const chance = `${node.chancePercent}% chance`;
		base = base ? `${base} (${chance})` : chance;
	}

	if (node.needsOverworldRain) base = base ? `${base} (Rain)` : "Rain";
	if (node.turnUpsideDown) base = base ? `${base} (Upside-down)` : "Upside-down";
	if (node.needsMultiplayer) base = base ? `${base} (Multiplayer)` : "Multiplayer";

	if (node.trigger === "trade" && node.heldItem) {
		base = `Trade (${node.heldItem.replace(/-/g, " ")})`;
	} else if (node.trigger === "trade" && node.tradeSpecies) {
		base = `Trade (for ${node.tradeSpecies.replace(/-/g, " ")})`;
	}

	if (node.gender === 1) base = base ? `${base} (Female)` : "Female";
	else if (node.gender === 2) base = base ? `${base} (Male)` : "Male";

	// Gen 8+: an evolution that only happens "in Galar" (e.g. Mime Jr. ->
	// Galarian Mr. Mime) regardless of the parent's own variety — distinct
	// from formLabel, which describes THIS node's own variety, not where its
	// evolution happened.
	if (node.region) {
		const regionLabel = capitalize(node.region);
		base = base ? `${base} (in ${regionLabel})` : `In ${regionLabel}`;
	}

	if (!node.timeOfDay) return base;
	const timeLabel = capitalize(node.timeOfDay);
	return base ? `${base} (${timeLabel})` : timeLabel;
}

// One entry per tab (across every generation's FLAVOR_TEXT_TABS_BY_GEN
// entry) that has a matching version in this species' data — missing for a
// tab only if the species genuinely never appeared in that game (always
// true for a species older than the tab's generation, e.g. a Gen 1-3 mon
// has no diamond-pearl entry). DetailScreen's version cycler filters this
// map's keys down to whichever generation is currently active.
export function extractFlavorTexts(
	species: Pick<RawSpecies, "flavor_text_entries">,
	tabs: readonly {
		key: string;
		versions: readonly string[];
	}[] = Object.values(FLAVOR_TEXT_TABS_BY_GEN).flat(),
): Record<string, string> {
	const english = species.flavor_text_entries.filter((e) => e.language.name === "en");
	const texts: Record<string, string> = {};
	for (const tab of tabs) {
		for (const version of tab.versions) {
			const match = english.find((e) => e.version.name === version);
			if (match) {
				texts[tab.key] = match.flavor_text.replace(/[\n\f\r]+/g, " ").trim();
				break;
			}
		}
	}
	return texts;
}

// A regional form's Pokédex text where its pokemon-form has some for a tab,
// else the species' (shared with the base form): Alolan Rattata reads its own
// Sun/Moon entry but Rattata's FireRed one, the only text that game has.
export function withFormFlavorTexts(
	speciesTexts: Record<string, string>,
	formEntries: RawSpecies["flavor_text_entries"],
): Record<string, string> {
	return { ...speciesTexts, ...extractFlavorTexts({ flavor_text_entries: formEntries }) };
}

// PokeAPI's `flavor_text_entries` carries every language and every game the
// species has ever appeared in — extractFlavorTexts only ever reads English
// entries from FLAVOR_TEXT_VERSION_GROUPS. Trimming it down before a raw
// species response is cached keeps a table load of ~400 rows from parsing a
// field that's only read once the detail view opens.
export function trimFlavorTextEntries(
	entries: RawSpecies["flavor_text_entries"],
	versionGroups: readonly string[] = FLAVOR_TEXT_VERSION_GROUPS,
): RawSpecies["flavor_text_entries"] {
	return entries.filter(
		(e) => e.language.name === "en" && versionGroups.includes(e.version.name),
	);
}

// Rarity is per game version, scoped down to `supportedVersions` (defaults
// to every version this app currently supports across all generations) so
// an item only appearing in an out-of-scope game (a spinoff like
// Colosseum/XD, or a generation not yet added) doesn't show at all, and
// doesn't pollute an in-scope item's rarity with that other game's possibly-
// different number. Each rarity is also tagged with its generation (via
// VERSION_TO_GENERATION) — this function itself stays Active-Gen-agnostic
// (every in-scope generation's rarities come back together), the same
// design as normalizeMoves/extractFlavorTexts; scopeToActiveGen
// (utils/activeGenScope.ts) does the actual Active Gen scoping, at display
// time. An item with no version_details left after filtering is dropped
// entirely.
export function normalizeHeldItemDetails(
	heldItems: RawPokemon["held_items"],
	supportedVersions: readonly string[] = FLAVOR_TEXT_VERSION_GROUPS,
): { name: string; rarities: { value: number; generationId: number }[] }[] {
	return heldItems
		.map((h) => {
			const distinct = new Map<string, { value: number; generationId: number }>();
			for (const v of h.version_details) {
				if (!supportedVersions.includes(v.version.name)) continue;
				const generationId = VERSION_TO_GENERATION[v.version.name];
				distinct.set(`${v.rarity}:${generationId}`, { value: v.rarity, generationId });
			}
			return {
				name: h.item.name,
				rarities: [...distinct.values()].sort((a, b) => a.generationId - b.generationId || a.value - b.value),
			};
		})
		.filter((h) => h.rarities.length > 0);
}

// Regional-form varieties show up in species.varieties the same way Mega
// ones do, exact-matching "{species}-{suffix}" for every suffix this app
// currently knows about (see REGIONAL_FORMS) — unlike Mega, a match here
// means a genuinely separate browsable row (see PokedexRepository's
// fetchRow), not a same-row detail-page toggle, so this returns enough to
// build one and to place it: `id` for the /pokemon/{id} fetch and the
// form's one cache key (from the variety's URL; a variety without one is left
// out), `key` (the variety name) for its pokemon-form text, and its base id
// and own generation, so no caller looks REGIONAL_FORMS up again (RegionalForm).
export function deriveRegionalForms(species: RawSpecies): RegionalForm[] {
	return species.varieties.flatMap((v) => {
		const suffix = extractFormSuffix(v.pokemon.name, species.name);
		const id = idFromUrl(v.pokemon.url);
		if (suffix === undefined || !(suffix in REGIONAL_FORMS) || id <= 0) return [];
		return [{ key: v.pokemon.name, id, baseId: species.id, generationId: REGIONAL_FORMS[suffix].generationId }];
	});
}

// Mega varieties show up in species.varieties as extra non-default entries
// named "{variety}-mega" or "{variety}-mega-x/-y/-z", where {variety} is the
// pokemon that Mega Evolves: usually the species' own name, but the default
// variety's name where the species has several (Meowstic: "meowstic-male-mega"
// and "meowstic-female-mega"; Tatsugiri: one per form). Matched against the
// viewed row's own name, like deriveGigantamaxForms below, so a row offers
// only its own Megas, and a regional form never inherits the base form's
// (Galarian Slowbro is "slowbro-galar"; only Kantonian Slowbro Mega Evolves).
//
// The name is trusted without a pokemon-form fetch per candidate: verified
// live 2026-11-21 (full /pokemon?limit=2000 scan) that every one of the 96
// "-mega" varieties has `is_mega: true` on its pokemon-form, a held-item
// trigger, and a version group of x-y, omega-ruby-alpha-sapphire or
// mega-dimension (Legends: Z-A's DLC). The 48 Z-A Megas were once on PokeAPI
// ahead of the games and were filtered out as non-canon; that allowlist was
// dropped once they shipped.
export function deriveMegaForms(pokemon: Pick<StoredPokemon, "name">, species: RawSpecies): MegaFormSummary[] {
	const prefix = `${pokemon.name}-mega`;
	return species.varieties.flatMap((v) => {
		const label = v.pokemon.name.startsWith(prefix) ? MEGA_SUFFIX_LABELS.get(v.pokemon.name.slice(prefix.length)) : undefined;
		return label ? [{ key: v.pokemon.name, label }] : [];
	});
}

const MEGA_SUFFIX_LABELS = new Map([["", "Mega"], ["-x", "Mega X"], ["-y", "Mega Y"], ["-z", "Mega Z"]]);

// Unlike Mega, matched against the CURRENTLY VIEWED variety's own name
// (`pokemon.name`), not the bare species name — verified live that a
// species with multiple non-Gigantamax varieties of its own (Toxtricity:
// "toxtricity-amped"/"toxtricity-low-key"; Urshifu:
// "urshifu-single-strike"/"urshifu-rapid-strike") gets a SEPARATE Gigantamax
// variety per one ("toxtricity-amped-gmax", "toxtricity-low-key-gmax", ...),
// not one shared "{species}-gmax". Since this app only ever browses a
// species' `is_default` variety (the other personality/strike variants
// aren't separately browsable, a pre-existing gap, not a new one), this
// naturally only ever surfaces the one Gigantamax form relevant to whichever
// row is actually being viewed.
export function deriveGigantamaxForms(pokemon: Pick<StoredPokemon, "name">, species: RawSpecies): GigantamaxFormSummary[] {
	const gmaxName = `${pokemon.name}-gmax`;
	return species.varieties
		.filter((v) => v.pokemon.name === gmaxName)
		.map((v) => ({ key: v.pokemon.name, label: "Gigantamax" }));
}

// A Gigantamax form's own images, fetched from its /pokemon/{key} response
// (see PokedexRepository.getGigantamaxForm) — Gigantamax changes no
// stats/types/abilities (verified live comparing Gengar vs. gengar-gmax),
// only the sprite/artwork, so there's nothing else to normalize here unlike
// toMegaFormDetail.
export function toGigantamaxFormDetail(images: ImageBundle): GigantamaxFormDetail {
	return {
		spriteDataUri: images.sprite,
		artworkDataUri: images.artwork,
		shinyDataUri: images.shiny,
		shinyArtworkDataUri: images.shinyArtwork,
	};
}

// Types/abilities/stats for a Mega form, fetched from its own /pokemon/{key}
// response (see PokedexRepository.getMegaForm) — everything else about a
// Mega (breeding, moves, evolution, flavor text) stays the base species'
// own data, since Mega is a battle-only transform, not a distinct entry.
export function toMegaFormDetail(
	pokemon: Pick<RawPokemon, "types" | "abilities" | "stats" | "past_stats" | "past_types" | "past_abilities">,
	images: ImageBundle,
): MegaFormDetail {
	return {
		typesAllGens: normalizeDatedTypes(pokemon),
		abilitiesAllGens: normalizeDatedAbilities(pokemon),
		statsAllGens: normalizeDatedStats(pokemon, "base_stat"),
		spriteDataUri: images.sprite,
		artworkDataUri: images.artwork,
		shinyDataUri: images.shiny,
		shinyArtworkDataUri: images.shinyArtwork,
	};
}

export function toTableRow(
	pokemon: StoredPokemon,
	species: RawSpecies,
): PokedexTableRow {
	const formSuffix = resolveRegionalFormSuffix(pokemon, species);
	const form = formSuffix ? REGIONAL_FORMS[formSuffix] : undefined;
	const stageOverride = EVOLUTION_STAGE_OVERRIDES[pokemon.name];
	return {
		id: pokemon.id,
		dexNumber: species.id,
		formLabel: form?.label ?? null,
		generationId: form?.generationId ?? resolveGenerationId(species.id),
		// Always the clean base species name ("rattata"), identical across a
		// species' default row and every regional-form row it has — pokemon.name
		// is the raw variety slug ("rattata-alola") instead, unsuited for
		// display; see utils/pokemonDisplay.ts's formatPokemonDisplayName for
		// how formLabel composes back in for the UI.
		name: species.name,
		pokemonName: pokemon.name,
		typesAllGens: normalizeDatedTypes(pokemon),
		statsAllGens: normalizeDatedStats(pokemon, "base_stat"),
		evYieldAllGens: normalizeDatedStats(
			WRONG_PAST_EV_YIELDS.has(pokemon.name) ? { ...pokemon, past_stats: [] } : pokemon, "effort",
		),
		abilitiesAllGens: normalizeDatedAbilities(pokemon),
		levelUpMoveNames: [...new Set(
			normalizeMoves(pokemon.moves)
				.filter((m) => m.learnMethod === "level-up")
				.map((m) => m.name),
		)],
		heldItemsAllGens: normalizeHeldItemDetails(pokemon.held_items),
		// Static lookup keyed by pokemon.name, not a fetch — see
		// ENCOUNTER_LOCATIONS in constants.ts.
		encounterLocationsAllGens: ENCOUNTER_LOCATIONS[pokemon.name] ?? [],
		height: pokemon.height,
		weight: pokemon.weight,
		catchRate: species.capture_rate,
		hatchCounter: species.hatch_counter,
		rarity: species.is_mythical ? "mythical" : species.is_legendary ? "legendary" : "normal",
		isBaby: species.is_baby,
		canMegaEvolve: deriveMegaForms(pokemon, species).length > 0,
		canGigantamax: deriveGigantamaxForms(pokemon, species).length > 0,
		// Static lookups, not fetches — see EVOLUTION_STAGES in constants.ts.
		// The override (keyed by pokemon.name) wins for the few rows whose own
		// form diverges from the species-wide table, e.g. plain Farfetch'd.
		evolutionStages: stageOverride?.evolutionStages ?? EVOLUTION_STAGES[species.id] ?? 0,
		isFinalStage: stageOverride?.isFinalStage ?? IS_FINAL_EVOLUTION_STAGE[species.id] ?? false,
		// Chain ids start at 1, so idFromUrl's 0 (no id) reads as none.
		evolutionChainId: idFromUrl(species.evolution_chain.url) || null,
	};
}

export function toEntry(
	pokemon: StoredPokemon,
	species: RawSpecies,
	evolutionChain: EvolutionNode | null,
	images: Omit<ImageBundle, "sprite">,
): PokedexEntry {
	return {
		...toTableRow(pokemon, species),
		artworkDataUri: images.artwork,
		shinyDataUri: images.shiny,
		shinyArtworkDataUri: images.shinyArtwork,
		flavorTexts: extractFlavorTexts(species),
		eggGroups: species.egg_groups.map((g) => g.name),
		genderRate: species.gender_rate,
		moves: normalizeMoves(pokemon.moves),
		evolutionChain,
		megaForms: deriveMegaForms(pokemon, species),
		gigantamaxForms: deriveGigantamaxForms(pokemon, species),
	};
}
