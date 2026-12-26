import type { TypeName } from "../data/constants";
import { knownGeneration, knownPokemon } from "../data/pokemonNames";
import { type AbilityName, abilityText, closestAbility, findAbility } from "../data/abilityNames";
import { applyDefenceEffects, defenceAbilityEffects } from "../data/defenceAbilities";
import { type TypeChartUse, typeChartUse } from "../data/fixedDamageMoves";
import { findHoldableItem, hasHeldItems, type HoldableItem } from "../data/holdableItems";
import { closestMove, findMove, moveKey, type MoveName, moveText } from "../data/moveNames";
import { averageHits } from "../data/multiHitMoves";
import type { AbilityEntry, MoveDetail, PokedexTableRow } from "../data/types";
import { type TypeChartEra, typeChartEra, typeMultiplier } from "../data/typeChart";
import { type MoveForGame, resolveMoveForGame } from "./moveForGame";
import { noHitText, teamGaps, type TeamStanding, unresistedText } from "./teamGaps";
import { hasAbilities, isTeamGame, teamGame, type TeamNote } from "./teamNote";
import type { RosterMember } from "./teamRoster";
import { closestName } from "./typoMatch";

// The Team analysis (CONTEXT.md): what the Team screen draws below the
// roster. Judged on the team's own generation, its typing and its type chart,
// and its moves in the team's game (teamGame), never Active Gen's, so this
// takes no Active Gen at all. DOM-free, so the whole reading is tested from
// rows and move details.

// Why a member is left out of the totals, or null when it counts. A later-
// generation member (Alolan Rattata on a Gen 1 team) is left out rather than
// typed as if it were in the team's generation, which would quietly analyse
// a different Pokémon; its column still shows, faded. A member with no row is
// one of two:
// - "unknown": not a Pokémon of the Data pack (misspelt, or newer than it);
// - "generation-off": one the pack has, whose generation is turned off. That is
//   the only thing that keeps a pack row from the browse rows.
export type Uncounted = "later-generation" | "unknown" | "generation-off";

// One of a member's moves, as its slot on the card draws it.
export interface MemberMove {
	// As read from the note (readTeamNote's slug): what the move menu's writes
	// find the entry by.
	name: string;
	// The real move it is, matched by any spelling of one ("Thunder Bolt", "Hi
	// Jump Kick"), or null for an unknown one (misspelt, or newer than the Data
	// pack), which is left out of offence.
	known: MoveName | null;
	// What its details and the learnset are looked up by: the matched PokeAPI
	// name, else the name as read.
	key: string;
	// What its chip, title and warnings show: the English name, else the name
	// as read, in words.
	label: string;
	// For an unknown one: the closest move ("Did you mean Thunderbolt?"), or
	// null when none is close or the member already has it. null otherwise.
	suggestion: MoveName | null;
	// Its values in the team's game, null for an unknown move or on a team
	// without a generation.
	shown: MoveForGame | null;
	// Neither the member nor a pre-evolution learns it in the team's game. Kept,
	// flagged and still counted: never removed. Never on a Gen 1-2 team, whose
	// games the pack's learnsets don't hold, nor for a member with no row, nor
	// for an unknown move, which no learnset could name.
	illegal: boolean;
}

// The ability a member is judged with on defence, as its card's chip shows
// it.
export interface MemberAbility {
	// As read from the note (readTeamNote's slug), or the species' one
	// ability's PokeAPI name when none is written.
	name: string;
	// The real ability it is, matched by any spelling of one ("Thick-Fat",
	// "ThickFat"), or null for one the pack doesn't know.
	known: AbilityName | null;
	// What legality, the defence effect and the picker's chosen option are
	// keyed by: the matched PokeAPI name, else the name as read.
	key: string;
	// What its chip, title and warnings show: the English name, else the name
	// as read, in words.
	label: string;
	// Written in the note; else the species' one ability at the team's
	// generation, which leaves nothing to pick (Gengar's Levitate in Gen 3).
	written: boolean;
	// Written, the member has a row, and the species has no such ability at the
	// team's generation. Kept, flagged and still counted. Never for an
	// unknown ability, which no species could list.
	illegal: boolean;
	// Written and the pack doesn't know it (misspelt, newer than the pack, or
	// a bare "As One"): judged on defence as no ability
	// (its key names no effect), with no fallback to the species' only one.
	unknown: boolean;
	// For an unknown one: the closest ability ("Did you mean
	// Static?"), or null when none is close. null otherwise.
	suggestion: AbilityName | null;
}

// A member's held item, as its card's chip shows it. Shown and checked, never
// analysed (TEAM_ANALYSIS_FOOTNOTE).
export interface MemberItem {
	// A PokeAPI item name, as written.
	name: string;
	// The holdable item it is, or null for a name that is none.
	// Found by its PokeAPI name or its name as the game prints it ("Normalium
	// Z" is `normalium-z--held`).
	known: HoldableItem | null;
	// Kept, flagged and still shown: "unknown" when it isn't a held item the
	// pack knows (misspelt, a Potion, or newer than the pack), "later-
	// generation" when it first exists after the team's generation (Covert
	// Cloak on a Gen 4 team).
	illegal: "unknown" | "later-generation" | null;
}

export interface TeamMemberState extends RosterMember {
	moves: MemberMove[];
	// null on a team without abilities (Gens 1-2, where a written one is
	// ignored and warned about by readTeamNote), or without a generation, or
	// when none is written and the species has a choice.
	ability: MemberAbility | null;
	// The ability picker's list: the species' abilities at the team's
	// generation, in slot order, the hidden one marked. [] without a row or
	// abilities.
	abilityOptions: AbilityEntry[];
	// null when none is written, or on a team without held items (Gen 1, where
	// a written one is ignored and warned about by readTeamNote) or without a
	// generation.
	item: MemberItem | null;
	// The member has moves and all of them are unknown: left out of offence
	// rather than judged by STAB, which would analyse a different set.
	offenceUncounted: boolean;
	uncounted: Uncounted | null;
	// For "unknown": the closest real name ("Did you mean pikachu?"),
	// or null when none is close. null otherwise.
	suggestion: string | null;
	// The member's own generation as its browse row holds it (a Regional
	// form's own, Alolan Rattata 7), whether or not it is on, or null for an
	// unknown name. "generation-off" names it.
	memberGeneration: number | null;
}

// What the data layer has for a team beside its roster (teamRoster).
export interface TeamData {
	// A move's details by its PokeAPI name (the repository's getMoveDetails).
	detailsOf: (move: string) => MoveDetail;
	// Whether the Pokémon with this row id can know a move in a game, learned
	// itself or as an earlier stage (TeamLines.canLearn).
	canLearn: (rowId: number, move: string, game: string) => boolean;
}

export interface DefenceRow {
	// The attacking type.
	type: TypeName;
	// Per slot, the member's multiplier against it: 0, 0.25, 0.5, 1, 2 or 4.
	// null where the member has no row. An uncounted member's value shows
	// but is in none of the counts.
	multipliers: (number | null)[];
	// Counts of counted members, never sums of multipliers: weak is 2x or 4x,
	// resist 1/2x or 1/4x, immune 0x.
	weak: number;
	// How many of the weak are at 4x or more.
	veryWeak: number;
	resist: number;
	immune: number;
	// Two or more weak, and the weak outnumber those that resist or are immune.
	sharedWeakness: boolean;
	// No counted member resists it or is immune.
	unresisted: boolean;
}

// One member's strongest attack at a coverage row's best multiplier.
export interface CoverageHit {
	slot: number;
	// The move's English name, or null for a member with no moves (STAB).
	move: string | null;
	// Its strength (attackStrength), or null where it isn't known.
	strength: number | null;
}

// Coverage: how hard the members counted on offence hit one defending type,
// by their damaging moves' types where moves are set and their own types
// (STAB) where not.
export interface CoverageRow {
	type: TypeName;
	// The best multiplier any counted member gets, and every slot that gets
	// it.
	best: number;
	bestSlots: number[];
	// Each of those slots' strongest move at `best`, strongest first.
	hits: CoverageHit[];
	// Super effective, but every such hit is a weak move (WEAK_STRENGTH).
	onlyWeak: boolean;
	// Super effective from one member only: lose it and nothing is left.
	oneHitter: boolean;
	noSuperEffective: boolean;
	// Every counted member hits it at 1/2x or 0x.
	walled: boolean;
}

export interface TeamAnalysis {
	// At most three lines: the worst shared weaknesses, the unresisted types,
	// and the types with no super-effective hit or that no member has a
	// damaging move; "No shared weaknesses" when all three are empty.
	headlines: string[];
	defence: DefenceRow[];
	// Empty when no member counts on offence.
	coverage: CoverageRow[];
	footnote: string;
}

export const TEAM_ANALYSIS_FOOTNOTE =
	"Types, abilities and moves where set. Not modelled: held items, offence abilities (-ate abilities, Scrappy, Tinted Lens), variable-type moves (counted as their listed type), Freeze-Dry.";

export interface TeamView {
	members: TeamMemberState[];
	// "N of M members counted" when any member is left out, and "… counted on
	// offence" when offence leaves out others.
	warnings: string[];
	// The game moves are judged in (teamGame), null without a generation.
	game: string | null;
	// Every unknown move, by slot: `move` as read (what a
	// "Did you mean" fix replaces), `label` its chip's text.
	unknownMoves: { slot: number; move: string; label: string; suggestion: MoveName | null }[];
	// Every unknown written ability, by slot: `ability` as
	// read, `label` its chip's text.
	unknownAbilities: { slot: number; ability: string; label: string; suggestion: AbilityName | null }[];
	analysis: TeamAnalysis | null;
}

// The product over the defender's types, a 0 anywhere making it 0, then its
// ability's effect as it worked in the generation (defenceAbilities.ts).
export function defendingMultiplier(
	era: TypeChartEra,
	attacking: TypeName,
	types: readonly string[],
	ability: string | null,
	generation: number,
): number {
	const product = types.reduce((p, type) => p * typeMultiplier(era, attacking, type as TypeName), 1);
	return ability === null ? product : applyDefenceEffects(product, attacking, defenceAbilityEffects(ability, generation));
}

// One thing a member attacks with: a type, how its damage reads the chart, and
// how hard it hits before that (move and strength as CoverageHit's).
export interface Attack {
	type: TypeName;
	chart: TypeChartUse;
	move: string | null;
	strength: number | null;
}

// What an attack does to a defender its type alone hits at `multiplier`. A
// fixed-damage move (fixedDamageMoves.ts) is 1x at best, and never resisted.
export function attackMultiplier(attack: Attack, multiplier: number): number {
	if (attack.chart === "chart") return multiplier;
	return attack.chart === "immunity-only" && multiplier === 0 ? 0 : 1;
}

// A super-effective hit from a move no stronger than this is called weak: a
// STAB Rock Smash (40) is, a STAB 50-power move isn't.
export const WEAK_STRENGTH = 60;

// A strength not known (a variable power such as Low Kick's, a fixed damage,
// or a member with no moves) ranks as an ordinary move.
const UNKNOWN_STRENGTH = 80;
const byStrength = (a: { strength: number | null }, b: { strength: number | null }) =>
	(b.strength ?? UNKNOWN_STRENGTH) - (a.strength ?? UNKNOWN_STRENGTH);

// How hard a move hits before stats and the type chart: its power in the
// team's game, times its accuracy, its average hits and 1.5 for STAB. null
// when the game lists no power for it.
function attackStrength(move: string, shown: MoveForGame, types: readonly string[]): number | null {
	if (shown.power === null) return null;
	const stab = types.includes(shown.type) ? 1.5 : 1;
	return Math.round(shown.power * averageHits(move) * ((shown.accuracy ?? 100) / 100) * stab);
}

// The best of a member's attacks against one defender, given what each
// attacking type does to it: the highest multiplier, then the strongest. null
// with no attacks.
export function bestAttack(attacks: readonly Attack[], against: (type: TypeName) => number): { attack: Attack; multiplier: number } | null {
	const hits = attacks.map((attack) => ({ attack, multiplier: attackMultiplier(attack, against(attack.type)) }));
	return hits.sort((a, b) => b.multiplier - a.multiplier || byStrength(a.attack, b.attack))[0] ?? null;
}

const EIGHTHS = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"];

// How a table cell writes a multiplier: 4×, 2×, ½, ¼, 0, and an ability's
// odd ones in eighths (Filter's 1½×, Dry Skin's 2½×), a fraction under 1x
// without the ×. A defence cell leaves 1× blank (blankOne), so the cells that
// matter stand out.
export function formatMultiplier(value: number | null, blankOne: boolean): string {
	if (value === null || (blankOne && value === 1)) return "";
	if (value === 0) return "0";
	const whole = Math.floor(value);
	const eighths = (value - whole) * 8;
	const text = Number.isInteger(eighths) ? `${whole === 0 ? "" : whole}${EIGHTHS[eighths]}` : String(Math.round(value * 100) / 100);
	return value >= 1 ? `${text}×` : text;
}

export const typeLabel = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);

const HEADLINE_WEAKNESSES = 3;

// The shared weaknesses, worst first: each weak member counts once and a 4x
// one twice, so two members at 4x come before three at 2x. A tie goes to the
// one more members share, then to type order (the sort is stable).
function weaknessLine(defence: readonly DefenceRow[]): string | null {
	const shared = defence.filter((r) => r.sharedWeakness).sort((a, b) => b.weak + b.veryWeak - (a.weak + a.veryWeak) || b.weak - a.weak);
	if (shared.length === 0) return null;
	const named = shared.slice(0, HEADLINE_WEAKNESSES).map((r, i) => {
		const severity = r.veryWeak === 0 ? "" : r.veryWeak === r.weak ? " (all 4×)" : ` (${r.veryWeak} at 4×)`;
		return `${r.weak} ${i === 0 ? "members weak " : ""}to ${typeLabel(r.type)}${severity}`;
	});
	const more = shared.length - named.length;
	return named.join(", ") + (more > 0 ? ` and ${more} more ${more === 1 ? "type" : "types"}` : "");
}

function headlinesOf(defence: readonly DefenceRow[], coverage: readonly CoverageRow[], noDamagingMove: boolean): string[] {
	const lines: string[] = [];
	const weaknesses = weaknessLine(defence);
	if (weaknesses) lines.push(weaknesses);
	const unresisted = defence.filter((r) => r.unresisted).map((r) => typeLabel(r.type));
	if (unresisted.length > 0) lines.push(unresistedText(unresisted.join(", ")));
	const noHit = coverage.filter((r) => r.noSuperEffective).map((r) => typeLabel(r.type));
	if (noHit.length > 0) lines.push(noHitText(noHit.join(", ")));
	if (noDamagingMove) lines.push("No member has a damaging move");
	return lines.length > 0 ? lines : ["No shared weaknesses"];
}

// A Pokémon from after the team's generation (by the row's own generation,
// so Alolan Rattata is Gen 7): uncounted here, and marked "not in Gen N" in
// the Team screen's quick-add. No generation, no later one.
export function isLaterGeneration(row: Pick<PokedexTableRow, "generationId">, generation: number | null): boolean {
	return generation !== null && row.generationId > generation;
}

// Every known name, lowest id first: the order closestName breaks a last tie
// by. The pack isn't in id order (a regional form follows its base).
let namesById: [string, string][] | null = null;

// The known name closest to a misspelt member, by Typo tolerance's rule (closestName, CONTEXT.md); a last tie goes to the lower id.
// A species' bare name stands for its default form, the first of its rows:
// "lycanroc" is lycanroc-midday, not the shorter lycanroc-dusk.
export function closestPokemonName(written: string): string | null {
	namesById ??= [...knownPokemon()]
		.sort(([, a], [, b]) => a.id - b.id)
		.flatMap(([name, { species }]): [string, string][] => [[name, name], [species, name]]);
	return closestName(written, namesById);
}

function memberMoves(member: RosterMember, generation: number | null, game: string | null, data: TeamData): MemberMove[] {
	const { row } = member;
	// A learnset can only answer for a game the pack keeps: a pickable one.
	const checkable = generation !== null && isTeamGame(generation, game);
	// A suggestion the member already has is dropped: the fix's Replace would
	// refuse it as a second copy.
	const held = new Set(member.moveNames.map(moveKey));
	return member.moveNames.map((name) => {
		const known = findMove(name);
		const key = moveKey(name);
		const label = moveText(name);
		if (!known) {
			const closest = closestMove(name);
			const suggestion = closest && !held.has(closest.name) ? closest : null;
			return { name, known, key, label, suggestion, shown: null, illegal: false };
		}
		const shown = game === null ? null : resolveMoveForGame(key, data.detailsOf(key), game);
		const illegal = checkable && row !== null && game !== null && !data.canLearn(row.id, key, game);
		return { name, known, key, label, suggestion: null, shown, illegal };
	});
}

// The member's ability and the picker's list, at the team's generation.
function memberAbility(member: RosterMember, generation: number | null): Pick<TeamMemberState, "ability" | "abilityOptions"> {
	if (!hasAbilities(generation)) return { ability: null, abilityOptions: [] };
	const abilityOptions = member.abilities ?? [];
	const names = [...new Set(abilityOptions.map((a) => a.name))];
	if (member.abilityName !== null) {
		const ability = abilityAsRead(member.abilityName);
		if (!ability.known) {
			const unknown = { ...ability, written: true, illegal: false, unknown: true, suggestion: closestAbility(member.abilityName) };
			return { ability: unknown, abilityOptions };
		}
		const illegal = member.row !== null && !names.includes(ability.key);
		return { ability: { ...ability, written: true, illegal, unknown: false, suggestion: null }, abilityOptions };
	}
	// Only when none is written: an unknown one is never swapped for this.
	const only = names.length === 1 ? names[0] : undefined;
	const implied = only === undefined ? null : { ...abilityAsRead(only), written: false, illegal: false, unknown: false, suggestion: null };
	return { ability: implied, abilityOptions };
}

// An ability as read, matched against the pack's.
function abilityAsRead(name: string): Pick<MemberAbility, "name" | "known" | "key" | "label"> {
	const known = findAbility(name);
	return { name, known, key: known?.name ?? name, label: abilityText(name) };
}

// Needs no row.
function memberItem(member: RosterMember, generation: number | null): MemberItem | null {
	if (member.itemName === null || generation === null || !hasHeldItems(generation)) return null;
	const known = findHoldableItem(member.itemName);
	const illegal = known === null ? "unknown" : known.generation > generation ? "later-generation" : null;
	return { name: member.itemName, known, illegal };
}

function memberState(member: RosterMember, generation: number | null, game: string | null, data: TeamData): TeamMemberState {
	const memberGeneration = knownGeneration(member.name);
	const moves = memberMoves(member, generation, game, data);
	const abilities = memberAbility(member, generation);
	const state = (uncounted: Uncounted | null, suggestion: string | null = null): TeamMemberState => ({
		...member,
		moves,
		...abilities,
		item: memberItem(member, generation),
		offenceUncounted: moves.length > 0 && moves.every((m) => m.known === null),
		uncounted,
		suggestion,
		memberGeneration,
	});
	if (member.row) return state(isLaterGeneration(member.row, generation) ? "later-generation" : null);
	return memberGeneration === null ? state("unknown", closestPokemonName(member.name)) : state("generation-off");
}

// What a counted member attacks with in the era: its damaging moves
// in the team's game where it has moves (status and unknown moves ignored),
// else its own types (STAB). A type the era lacks
// (a hand-written later move) hits nothing there.
export function attacksOf(era: TypeChartEra, member: TeamMemberState, generation: number): Attack[] {
	const types = member.types ?? [];
	if (member.moves.length === 0) return stabAttacks(types);
	return member.moves.flatMap((m): Attack[] => {
		if (!m.shown || !isDamaging(m) || !(era.types as readonly string[]).includes(m.shown.type)) return [];
		const chart = typeChartUse(m.key, generation);
		return [{ type: m.shown.type as TypeName, chart, move: m.label, strength: attackStrength(m.key, m.shown, types) }];
	});
}

// A Pokémon judged without moves: one attack of each of its own types.
export function stabAttacks(types: readonly string[]): Attack[] {
	return types.map((type) => ({ type: type as TypeName, chart: "chart", move: null, strength: null }));
}

// The best multiplier the attacks get against each type of the era.
export function bestMultipliers(era: TypeChartEra, attacks: readonly Attack[]): ReadonlyMap<TypeName, number> {
	return new Map(era.types.map((type) => [type, bestAttack(attacks, (attacking) => typeMultiplier(era, attacking, type))?.multiplier ?? 0]));
}

const NO_OFFENCE: ReadonlyMap<TypeName, number> = new Map();

// A counted member's offence as a team's gaps read it (TeamStanding).
export function memberOffence(era: TypeChartEra, member: TeamMemberState, generation: number): ReadonlyMap<TypeName, number> | null {
	const attacks = attacksOf(era, member, generation);
	if (attacks.length > 0) return bestMultipliers(era, attacks);
	return member.moves.length > 0 && member.moves.every((move) => move.known !== null && !isDamaging(move)) ? NO_OFFENCE : null;
}

export const isDamaging = (move: MemberMove) => move.shown !== null && move.shown.category !== "status";

// `roster` is teamRoster's for this same team.
export function analyseTeam(team: Pick<TeamNote, "generation" | "game">, roster: readonly RosterMember[], data: TeamData): TeamView {
	const game = teamGame(team);
	const members = roster.map((m) => memberState(m, team.generation, game, data));
	const unknownMoves = members.flatMap((m) =>
		m.moves.flatMap((move) => (move.known === null ? [{ slot: m.slot, move: move.name, label: move.label, suggestion: move.suggestion }] : [])),
	);
	const unknownAbilities = members.flatMap((m) =>
		m.ability?.unknown ? [{ slot: m.slot, ability: m.ability.name, label: m.ability.label, suggestion: m.ability.suggestion }] : [],
	);
	const era = team.generation === null ? undefined : typeChartEra(team.generation);
	if (!era || team.generation === null) return { members, warnings: [], game, unknownMoves, unknownAbilities, analysis: null };

	const counted = members.filter((m) => m.uncounted === null).length;
	const offenceCounted = members.filter((m) => m.uncounted === null && !m.offenceUncounted).length;
	const warnings = counted < members.length ? [`${counted} of ${members.length} members counted`] : [];
	if (offenceCounted < counted) warnings.push(`${offenceCounted} of ${members.length} members counted on offence`);
	// Nothing to judge: every count would be 0 and every type a finding.
	if (counted === 0) return { members, warnings, game, unknownMoves, unknownAbilities, analysis: null };

	const generation = team.generation;
	const matchups = era.types.map((type) => ({
		type,
		multipliers: members.map((m) => (m.types ? defendingMultiplier(era, type, m.types, m.ability?.key ?? null, generation) : null)),
	}));
	const standings = members
		.filter((m) => m.uncounted === null)
		.map((m): TeamStanding => ({
			defence: new Map(matchups.map(({ type, multipliers }) => [type, multipliers[m.slot] ?? 1])),
			offence: memberOffence(era, m, generation),
		}));
	const gaps = teamGaps(era.types, standings);
	const defence = matchups.map(({ type, multipliers }): DefenceRow => {
		const countedValues = multipliers.filter((x, slot): x is number => x !== null && members[slot]?.uncounted === null);
		const weak = countedValues.filter((x) => x > 1).length;
		const veryWeak = countedValues.filter((x) => x >= 4).length;
		const resist = countedValues.filter((x) => x > 0 && x < 1).length;
		const immune = countedValues.filter((x) => x === 0).length;
		return {
			type,
			multipliers,
			weak,
			veryWeak,
			resist,
			immune,
			sharedWeakness: gaps.shared.includes(type),
			unresisted: gaps.unresisted.includes(type),
		};
	});

	// A member with only status moves counts, and hits nothing.
	const attackers = members.flatMap((m) => {
		if (m.uncounted !== null || m.offenceUncounted) return [];
		const attacks = attacksOf(era, m, generation);
		return attacks.length > 0 ? [{ slot: m.slot, attacks }] : [];
	});
	// Said only when every counted member's moves are known: an unknown one may
	// be the damaging one.
	const noDamagingMove = standings.every((m) => m.offence?.size === 0);
	const coverage = attackers.length === 0 ? [] : era.types.map((type): CoverageRow => {
		const all = attackers.flatMap(({ slot, attacks }) => {
			const hit = bestAttack(attacks, (attacking) => typeMultiplier(era, attacking, type));
			return hit ? [{ slot, value: hit.multiplier, move: hit.attack.move, strength: hit.attack.strength }] : [];
		});
		const best = Math.max(...all.map((h) => h.value));
		const atBest = all.filter((h) => h.value === best);
		const superEffective = !gaps.noHit?.includes(type);
		return {
			type,
			best,
			bestSlots: atBest.map((h) => h.slot),
			hits: atBest.map(({ slot, move, strength }) => ({ slot, move, strength })).sort(byStrength),
			onlyWeak: superEffective && atBest.every((h) => h.strength !== null && h.strength <= WEAK_STRENGTH),
			oneHitter: superEffective && atBest.length === 1,
			noSuperEffective: !superEffective,
			walled: best <= 0.5,
		};
	});

	return {
		members,
		warnings,
		game,
		unknownMoves,
		unknownAbilities,
		analysis: { headlines: headlinesOf(defence, coverage, noDamagingMove), defence, coverage, footnote: TEAM_ANALYSIS_FOOTNOTE },
	};
}
