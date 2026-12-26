// What the Data pack's builder makes of PokeAPI's records: the app's own
// shapes, with the corrections kept by hand for what PokeAPI has wrong. No I/O.

import {
	FLAVOR_TEXT_TABS_BY_GEN,
	FLAVOR_TEXT_VERSION_GROUPS,
	MOVE_DESCRIPTION_VERSION_GROUPS,
	MOVE_VERSION_GROUPS,
	REGIONAL_FORMS,
	resolveGenerationId,
	VERSION_TO_GENERATION,
} from "../src/data/constants";
import type { PackRow } from "../src/data/packParts";
import type {
	DatedAbilities,
	DatedStats,
	DatedTypes,
	EvolutionNode,
	GigantamaxFormSummary,
	MegaFormSummary,
	MoveDetail,
	MoveEntry,
	StatBlock,
} from "../src/data/types";
import { alternateForm, handKeptLabel } from "./alternate-forms";
import type {
	NamedApiResource,
	RawAbility,
	RawEvolutionChain,
	RawEvolutionChainLink,
	RawItem,
	RawMove,
	RawPokemon,
	RawSpecies,
} from "./pokeapi-types";

const STAT_KEY_MAP: Record<string, keyof StatBlock> = {
	hp: "hp",
	attack: "attack",
	defense: "defense",
	"special-attack": "specialAttack",
	"special-defense": "specialDefense",
	speed: "speed",
};

// PokeAPI's types/abilities arrive slot-keyed; callers want slot order. Returns
// a copy: an in-place .sort would reorder the caller's own record.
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

export function normalizeMoves(
	rawMoves: RawPokemon["moves"],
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
	for (const { move, version_group_details } of rawMoves) {
		for (const detail of version_group_details) {
			const versionGroup = detail.version_group.name;
			if (!versionGroups.includes(versionGroup)) continue;
			const learnMethod = detail.move_learn_method.name;
			const levelLearnedAt = detail.level_learned_at;
			const dedupeKey = `${move.name}|${learnMethod}|${levelLearnedAt}|${versionGroup}`;
			if (seen.has(dedupeKey)) continue;
			seen.add(dedupeKey);
			moves.push({ name: move.name, levelLearnedAt, learnMethod, versionGroup });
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

// A chain member straight out of normalizeEvolutionChain. `varietyName` is the
// variety ("rattata-alola") whose pokemon id the raw chain didn't give, so `id`
// is still the species' default id until resolveEvolutionVarietyIds replaces it.
export interface UnresolvedEvolutionNode extends Omit<EvolutionNode, "children"> {
	varietyName?: string;
	children: UnresolvedEvolutionNode[];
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
// given `pokemon` *is* one of them, and if so which suffix — used
// both by toPackRow (to compute dexNumber/formLabel/generationId) and by
// normalizeEvolutionChainForViewed when building the `context` passed into
// normalizeEvolutionChain for a regional-form row's own chain.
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
): UnresolvedEvolutionNode {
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
// the caller already knows it precisely (it's the same numeric id
// used to fetch whichever row is being viewed) — avoids this function ever
// having to guess a variety's own id. `speciesName` (the row's *base* species
// name, e.g. "muk") is what locates the viewed node within the chain — it's
// not always the chain's structural root, e.g. Muk/Exeggutor/Marowak are all
// evolved stages.
export function normalizeEvolutionChain(
	link: RawEvolutionChainLink,
	context?: { formSuffix: string; ownFormSuffix?: string; rootId: number; speciesName: string },
): UnresolvedEvolutionNode {
	return buildEvolutionNode(link, idFromUrl(link.species.url), undefined, undefined, undefined, context);
}

// A species' varieties as pack-builder.ts reads them from species.varieties:
// each pokemon's name and id. The default variety's id is the species id.
export interface SpeciesVariety {
	name: string;
	id: number;
}

// Replaces each placeholder id varietyIdFromForm left (a node carrying
// `varietyName`) with that variety's real pokemon id, looked up by name among
// `varietiesOf(dexNumber)`. A miss keeps the species' default id: the name is a
// cosmetic form with no pokemon of its own ("vivillon-polar",
// "alcremie-ruby-cream-..."), and the card then shows the plain form, never an
// unrelated pokemon.
//
// Siblings that end on the same id are then merged, keeping the first: one
// card per pokemon. The 20 Vivillon patterns or 63 Alcremie decorations all
// land on the species id, while a real variety keeps its own card (Lycanroc
// Midnight, Wormadam Sandy, Meowstic female). The view keys cards by id, so
// this also keeps the keys unique. Siblings left sharing a species are then
// told apart by labelSiblingVarieties.
export function resolveEvolutionVarietyIds(
	{ varietyName, ...node }: UnresolvedEvolutionNode,
	varietiesOf: (dexNumber: number) => readonly SpeciesVariety[],
): EvolutionNode {
	const resolved = node.children.map((c) => resolveEvolutionVarietyIds(c, varietiesOf));
	const children: EvolutionNode[] = [];
	for (const child of resolved) {
		if (!children.some((c) => c.id === child.id)) children.push(child);
	}
	const id = varietyName === undefined ? node.id : (varietiesOf(node.dexNumber).find((v) => v.name === varietyName)?.id ?? node.id);
	return { ...node, id, children: labelSiblingVarieties(children, varietiesOf) };
}

// Sibling cards of one species with no regional label read the same ("#745
// Lycanroc" three times), so each takes its variety's own suffix as its
// label: "midday"/"midnight"/"dusk" Lycanroc, "plant"/"sandy"/"trash"
// Wormadam, "low key" Toxtricity (the view capitalizes it, as it does the
// name). A regional label is kept, and a default variety named after its
// species gets none, so Raichu beside Alolan Raichu reads as before. A lone
// card is already distinct: Darmanitan stays "Darmanitan", not "Standard".
function labelSiblingVarieties(
	children: EvolutionNode[],
	varietiesOf: (dexNumber: number) => readonly SpeciesVariety[],
): EvolutionNode[] {
	const shared = new Set(children.map((c) => c.dexNumber).filter((dex, i, all) => all.indexOf(dex) !== i));
	return children.map((child) => {
		if (child.formLabel !== null || !shared.has(child.dexNumber)) return child;
		const name = varietiesOf(child.dexNumber).find((v) => v.id === child.id)?.name;
		const suffix = name === undefined ? undefined : extractFormSuffix(name, child.name);
		return suffix ? { ...child, formLabel: suffix.replace(/-/g, " ") } : child;
	});
}

// The one the Data pack's builder calls for a row's chain: given a species' raw chain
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
): UnresolvedEvolutionNode {
	const ownFormSuffix = resolveRegionalFormSuffix({ name: viewed.pokemonName }, { name: viewed.speciesName });
	const pathSuffix = ownFormSuffix ?? inferAncestorFormSuffix(chain, viewed.speciesName);
	return normalizeEvolutionChain(
		chain,
		pathSuffix
			? { formSuffix: pathSuffix, ownFormSuffix, rootId: viewed.id, speciesName: viewed.speciesName }
			: undefined,
	);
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
// the SAME object when no entry needs touching.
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
//   of the parent: a cloak, pattern or Own Tempo Rockruff gates nothing. A
//   gate on an alternate form (Small Pumpkaboo) does, so chainOfForm has cut
//   the chain by those before this drops them.
// - evolved_form is dropped when it names the child's own default form
//   (by name, or a pokemon-form id equal to the species id, as default forms
//   number like their species: lycanroc-midday is pokemon-form 745). Any
//   other evolved_form stays, since it says which variety results
//   (Lycanroc Midnight); resolveEvolutionVarietyIds sorts real varieties
//   from cosmetic ones.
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

// Per-form version of evolutionFamilyDepth + leaf-ness (evolutionStage), for
// the rows whose species-wide value is wrong for their own form.
// evolutionFamilyDepth deliberately counts every `evolves_to` child (so Farfetch'd's family reads 1), which makes plain Kanto Farfetch'd — that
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
// with no gating at all) isn't returned; evolutionStage falls back to the
// species-wide value, which is correct for every ungated row.
export interface FormEvolutionReach {
	speciesName: string;
	varietyName: string;
	evolutionStages: number;
	isFinalStage: boolean;
}

// An entry gated on a form the app doesn't model as regional (Deerling's
// seasons, Shellos' west/east sea) is treated as
// open to every form — same REGIONAL_FORMS filter inferAncestorFormSuffix
// uses, so those species keep their species-wide value. A gate on an alternate
// form (White-Striped Basculin) does count, but every row's chain has had those
// routes cut by then (chainOfForm).
function isRegionalFormGate(baseForm: { name: string }, parentSpeciesName: string): boolean {
	const suffix = extractFormSuffix(baseForm.name, parentSpeciesName);
	return suffix !== undefined && suffix in REGIONAL_FORMS;
}

function reachableEntries(parent: RawEvolutionChainLink, child: RawEvolutionChainLink, parentVariety: string) {
	return child.evolution_details.filter(
		(d) => !d.base_form || !isRegionalFormGate(d.base_form, parent.species.name) || d.base_form.name === parentVariety,
	);
}

function childVariety(child: RawEvolutionChainLink, entry: RawEvolutionChainLink["evolution_details"][number]): string {
	return entry.evolved_form?.name ?? child.species.name;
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

// A regional or alternate form's Pokédex text where its pokemon-form has some for a tab,
// else the species' (shared with the base form): Alolan Rattata reads its own
// Sun/Moon entry but Rattata's FireRed one, the only text that game has.
export function withFormFlavorTexts(
	speciesTexts: Record<string, string>,
	formEntries: RawSpecies["flavor_text_entries"],
): Record<string, string> {
	return { ...speciesTexts, ...extractFlavorTexts({ flavor_text_entries: formEntries }) };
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

// The ids of a species' alternate forms that get a row (CONTEXT.md "Alternate
// form"), which ALTERNATE_FORMS names in full.
export function alternateFormIds(species: RawSpecies): number[] {
	return species.varieties.filter((v) => alternateForm(v.pokemon.name)).map((v) => idFromUrl(v.pokemon.url)).filter((id) => id > 0);
}

// The part of its species' raw chain a form's row is in, read before
// canonicalizeEvolutionChain drops the gates on alternate forms, and the
// alternate form that part starts at (null: the chain's first species).
//
// A route gated on an alternate form is that form's alone, whichever row asks. So
// one the chain evolves into by such a route is on that form's line (Small
// Gourgeist on Small Pumpkaboo's, both Basculegion on White-Striped Basculin's),
// and every other line lacks the route (Average Pumpkaboo's has one Gourgeist,
// Red-Striped Basculin's nothing). A gate on a form without a row (Own Tempo
// Rockruff, Floette's colours) leaves the route open, or no row would show it.
//
// A link with no method at all isn't an evolution: PokeAPI puts Manaphy under
// Phione, which it breeds. So neither line has the other.
//
// Otherwise a form keeps the chain, siblings included (Midnight Lycanroc), but for
// an alternate form the chain never evolves into by name: it is on the species'
// link, yet nothing evolves into it (Bloodmoon Ursaluna, Eternal Floette, Partner Pikachu). So its
// line starts at itself, with the evolutions gated on it or on nothing:
// Blue-Striped Basculin has none.
export function chainOfForm(
	raw: RawEvolutionChain, speciesName: string, pokemonName: string,
): { raw: RawEvolutionChain; startsAt: string | null } {
	const link = findSpecies(raw.chain, speciesName);
	if (!link) throw new Error(`${speciesName} is not in its own evolution chain`);
	const route = link.evolution_details.find((d) => (d.evolved_form ?? d.evolved_pokemon_form)?.name === pokemonName);
	const gate = route && gateOf(route);
	const parent = parentOf(raw.chain, link);
	if (gate !== undefined && parent && alternateForm(gate)) return chainOfForm(raw, parent.species.name, gate);
	if (route || !alternateForm(pokemonName)) {
		const closed = (l: RawEvolutionChainLink): RawEvolutionChainLink => ({
			...l, evolves_to: openTo(l.evolves_to, (d) => !alternateForm(gateOf(d) ?? "")).map(closed),
		});
		return { raw: { ...raw, chain: closed(lineStart(raw.chain, link)) }, startsAt: null };
	}
	const evolves_to = openTo(link.evolves_to, (d) => [undefined, pokemonName].includes(gateOf(d)));
	return { raw: { ...raw, chain: { ...link, evolution_details: [], evolves_to } }, startsAt: pokemonName };
}

// The variety an entry says must evolve, under either field name.
const gateOf = (d: EvolutionDetail): string | undefined => (d.base_form ?? d.required_pokemon_form)?.name;

// The children left once only the entries `isOpen` accepts count; one with no
// entries at all doesn't evolve from this one.
function openTo(children: readonly RawEvolutionChainLink[], isOpen: (d: EvolutionDetail) => boolean): RawEvolutionChainLink[] {
	return children.flatMap((child) => {
		const evolution_details = child.evolution_details.filter(isOpen);
		return evolution_details.length > 0 ? [{ ...child, evolution_details }] : [];
	});
}

// The first species of the line `link` is in: up from it for as long as something
// evolves into it.
function lineStart(root: RawEvolutionChainLink, link: RawEvolutionChainLink): RawEvolutionChainLink {
	const parent = link.evolution_details.length > 0 ? parentOf(root, link) : undefined;
	return parent ? lineStart(root, parent) : link;
}

function parentOf(root: RawEvolutionChainLink, link: RawEvolutionChainLink): RawEvolutionChainLink | undefined {
	if (root.evolves_to.includes(link)) return root;
	for (const child of root.evolves_to) {
		const found = parentOf(child, link);
		if (found) return found;
	}
	return undefined;
}

// One regional form a species has (CONTEXT.md "Regional form"), as
// deriveRegionalForms reads it from the species' varieties: `id` is its
// numeric PokeAPI id, its row's too, `key` the
// variety name (its pokemon-form text), `baseId` its base Pokémon's dex id,
// and `generationId` its OWN generation (REGIONAL_FORMS), which can differ
// from its base's dex range (Alolan Rattata: base 19, generation 7).
export interface RegionalForm {
	key: string;
	id: number;
	baseId: number;
	generationId: number;
}

// Regional-form varieties show up in species.varieties the same way Mega
// ones do, exact-matching "{species}-{suffix}" for every suffix this app
// currently knows about (see REGIONAL_FORMS) — unlike Mega, a match here
// means a genuinely separate browsable row, not a same-row detail-page toggle, so this returns enough to
// build one and to place it: `id` for its /pokemon/{id} record and
// its images (from the variety's URL; a variety without one is left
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
// Two Megas are named for the species alone, whichever form they belong to:
// MEGA_OWNERS places those.
//
// The name is trusted without a pokemon-form fetch per candidate: verified
// live 2026-11-21 (full /pokemon?limit=2000 scan) that every one of the 96
// "-mega" varieties has `is_mega: true` on its pokemon-form, a held-item
// trigger, and a version group of x-y, omega-ruby-alpha-sapphire or
// mega-dimension (Legends: Z-A's DLC). The 48 Z-A Megas were once on PokeAPI
// ahead of the games and were filtered out as non-canon; that allowlist was
// dropped once they shipped.
export function deriveMegaForms(pokemon: Pick<RawPokemon, "name">, species: RawSpecies): MegaFormSummary[] {
	return species.varieties.flatMap(({ pokemon: { name } }) => {
		const [, base, suffix] = /^(.+)-mega(.*)$/.exec(name) ?? [];
		const label = MEGA_SUFFIX_LABELS.get(suffix);
		const owners = name in MEGA_OWNERS ? MEGA_OWNERS[name] : [base];
		return label && owners.includes(pokemon.name) ? [{ key: name, label }] : [];
	});
}

// The rows that hold a Mega whose name doesn't say, told by its stats: a Mega
// keeps its base's HP (compared 2026-12-26).
// - Floette's has Eternal Floette's 74, not plain Floette's 54, and its other
//   stats are Eternal's plus exactly 100.
// - Zygarde's has Complete Zygarde's 216. Complete is battle only and has no
//   row, but either row can become it, with Power Construct.
// Magearna's and Tatsugiri's other Megas stay out: their base forms have no row.
const MEGA_OWNERS: Record<string, readonly string[]> = {
	"floette-mega": ["floette-eternal"],
	"zygarde-mega": ["zygarde-50", "zygarde-10"],
};

const MEGA_SUFFIX_LABELS = new Map([["", "Mega"], ["-x", "Mega X"], ["-y", "Mega Y"], ["-z", "Mega Z"]]);

// Unlike Mega, matched against the CURRENTLY VIEWED variety's own name
// (`pokemon.name`), not the bare species name — verified live that a
// species with multiple non-Gigantamax varieties of its own (Toxtricity:
// "toxtricity-amped"/"toxtricity-low-key"; Urshifu:
// "urshifu-single-strike"/"urshifu-rapid-strike") gets a SEPARATE Gigantamax
// variety per one ("toxtricity-amped-gmax", "toxtricity-low-key-gmax", ...),
// not one shared "{species}-gmax". Each of
// those has a row of its own (ALTERNATE_FORMS), and so gets only its own
// Gigantamax form.
export function deriveGigantamaxForms(pokemon: Pick<RawPokemon, "name">, species: RawSpecies): GigantamaxFormSummary[] {
	const gmaxName = `${pokemon.name}-gmax`;
	return species.varieties
		.filter((v) => v.pokemon.name === gmaxName)
		.map((v) => ({ key: v.pokemon.name, label: "Gigantamax" }));
}

// Pokemon whose past EV yields on PokeAPI are wrong (2026-12), by RawPokemon.name.
// In the games their yield never changed, so today's applies to every
// generation; the base stats in the same past_stats entries are right. Found
// by comparing every species with the Gen 3 and Gen 4 game data (pret's
// pokeemerald and pokeplatinum), which agreed on everything else, then these
// six with Serebii's Gen 5-7 pages. Drop a name once PokeAPI corrects it: a past
// entry's `effort` should match the current one.
const WRONG_PAST_EV_YIELDS: ReadonlySet<string> = new Set([
	"raichu", "alakazam", "electrode", "delcatty", "stoutland", "beartic",
]);

// CONTEXT.md "Evolution stage": the row's own form where the chain tells its
// forms apart, else the species'.
function evolutionStage(
	chain: RawEvolutionChainLink,
	speciesName: string,
	pokemonName: string,
): Pick<PackRow, "evolutionStages" | "isFinalStage"> {
	const own = evolutionReachByForm(chain).find((reach) => reach.varietyName === pokemonName);
	if (own) return { evolutionStages: own.evolutionStages, isFinalStage: own.isFinalStage };
	const link = findSpecies(chain, speciesName);
	if (!link) throw new Error(`${speciesName} is not in its own evolution chain`);
	return { evolutionStages: evolutionFamilyDepth(chain), isFinalStage: link.evolves_to.length === 0 };
}

function findSpecies(link: RawEvolutionChainLink, name: string): RawEvolutionChainLink | undefined {
	if (link.species.name === name) return link;
	for (const child of link.evolves_to) {
		const found = findSpecies(child, name);
		if (found) return found;
	}
	return undefined;
}

// A Pokémon's browse row, but for its capture places, which the pack holds in a
// part of their own. `chain` is its part of the species' raw chain (chainOfForm),
// canonicalized.
export function toPackRow(pokemon: RawPokemon, species: RawSpecies, chain: RawEvolutionChainLink): PackRow {
	const formSuffix = resolveRegionalFormSuffix(pokemon, species);
	const form = formSuffix ? REGIONAL_FORMS[formSuffix] : alternateForm(pokemon.name);
	return {
		id: pokemon.id,
		dexNumber: species.id,
		formLabel: form?.label ?? handKeptLabel(pokemon.name),
		generationId: form?.generationId ?? resolveGenerationId(species.id),
		// Always the clean base species name ("rattata"), identical across a
		// species' default row and every form's row it has — pokemon.name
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
		height: pokemon.height,
		weight: pokemon.weight,
		catchRate: species.capture_rate,
		hatchCounter: species.hatch_counter,
		rarity: species.is_mythical ? "mythical" : species.is_legendary ? "legendary" : "normal",
		isBaby: species.is_baby,
		canMegaEvolve: deriveMegaForms(pokemon, species).length > 0,
		canGigantamax: deriveGigantamaxForms(pokemon, species).length > 0,
		...evolutionStage(chain, species.name, pokemon.name),
		// Chain ids start at 1, so idFromUrl's 0 (no id) reads as none.
		evolutionChainId: idFromUrl(species.evolution_chain.url) || null,
	};
}
