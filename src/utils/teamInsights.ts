import type { TypeName } from "../data/constants";
import { typeChartUse } from "../data/fixedDamageMoves";
import { moveRoles, type RoleKey, TEAM_ROLES } from "../data/moveRoles";
import { type TypeChartEra, typeChartEra, typeMultiplier } from "../data/typeChart";
import type { PokedexTableRow, StatBlock } from "../data/types";
import { resolveDatedAbilities } from "./abilities";
import { resolveDatedStats, totalStat } from "./stats";
import {
	type Attack,
	attacksOf,
	bestAttack,
	type CoverageRow,
	type DefenceRow,
	defendingMultiplier,
	isDamaging,
	isLaterGeneration,
	type MemberMove,
	stabAttacks,
	type TeamMemberState,
	typeLabel,
} from "./teamAnalysis";
import { resolveDatedTypes } from "./typing";

// What the Team analysis tabs say past the two type tables (CONTEXT.md "Team
// analysis"): pure readings of analyseTeam's members, at the team's own
// generation. Only members it counts are read. The two that scan every row
// (hardToHit, suggestChanges) are called only while their tab shows.

const isCounted = (m: TeamMemberState) => m.uncounted === null;

const typeList = (types: readonly string[]) => types.map(typeLabel).join(", ");

// "a, b or c", after a "No".
function sentenceList(words: readonly string[]): string {
	return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
}

// --- Coverage ---

// What the coverage table's marks add up to.
export function coverageNotes(coverage: readonly CoverageRow[]): string[] {
	const weak = coverage.filter((r) => r.onlyWeak).map((r) => r.type);
	const one = coverage.filter((r) => r.oneHitter && !r.onlyWeak).map((r) => r.type);
	const notes: string[] = [];
	if (weak.length > 0) notes.push(`Only a weak hit on ${typeList(weak)}`);
	if (one.length > 0) notes.push(`Only one member hits ${typeList(one)}`);
	return notes;
}

// --- Attack split ---

// Through Gen 3 a move's category was its type's (CONTEXT.md "Move category"),
// and the one PokeAPI gives it is today's.
const PHYSICAL_TYPES_BEFORE_GEN_4: ReadonlySet<string> = new Set([
	"normal", "fighting", "flying", "poison", "ground", "rock", "bug", "ghost", "steel",
]);

export function attackCategory(shown: { type: string; category: string }, generation: number): "physical" | "special" {
	if (generation < 4) return PHYSICAL_TYPES_BEFORE_GEN_4.has(shown.type) ? "physical" : "special";
	return shown.category === "physical" ? "physical" : "special";
}

// Moves whose damage reads neither attacking stat of the user, or the higher.
const OTHER_STAT_MOVES: ReadonlySet<string> = new Set([
	"body-press", "foul-play", "photon-geyser", "light-that-burns-the-sky", "tera-blast", "tera-starstorm", "shell-side-arm",
]);

export interface AttackSplit {
	physical: number;
	special: number;
	// "Mostly physical: …", from LOPSIDED of four or more attacks.
	note: string | null;
	// A move that uses a member's clearly lower attacking stat. One with a role
	// (U-turn, Rapid Spin) is there for that, so it isn't named.
	mismatches: { slot: number; move: string; category: "physical" | "special"; uses: number; other: number }[];
}

const LOPSIDED = 0.75;
const LOPSIDED_MIN_MOVES = 4;
const MISMATCH = 0.8;

export function attackSplit(members: readonly TeamMemberState[], generation: number): AttackSplit {
	const split: AttackSplit = { physical: 0, special: 0, note: null, mismatches: [] };
	for (const member of members.filter(isCounted)) {
		for (const move of member.moves) {
			// A fixed damage reads no stat.
			if (!move.shown || !isDamaging(move) || typeChartUse(move.key, generation) !== "chart") continue;
			const category = attackCategory(move.shown, generation);
			split[category]++;
			// Gen 1's one Special stat isn't kept (CONTEXT.md "Active Gen scoping").
			if (generation === 1 || !member.row || OTHER_STAT_MOVES.has(move.key) || moveRoles(move.key, generation).length > 0) continue;
			const { attack, specialAttack } = resolveDatedStats(member.row.statsAllGens, generation);
			const [uses, other] = category === "physical" ? [attack, specialAttack] : [specialAttack, attack];
			if (uses < other * MISMATCH) split.mismatches.push({ slot: member.slot, move: move.label, category, uses, other });
		}
	}
	const total = split.physical + split.special;
	if (total >= LOPSIDED_MIN_MOVES) {
		if (split.physical >= total * LOPSIDED) split.note = "Mostly physical: one high-Defense Pokémon stops most of it";
		else if (split.special >= total * LOPSIDED) split.note = "Mostly special: one high-Special Defense Pokémon stops most of it";
	}
	return split;
}

// --- Roles ---

export interface TeamRoleRow {
	key: RoleKey;
	label: string;
	// What the role is for, in a sentence.
	description: string;
	by: { slot: number; moves: string[] }[];
}

// Each role with the members whose moves play it. A move still loading counts:
// a role goes by its name.
export function teamRoles(members: readonly TeamMemberState[], generation: number): { rows: TeamRoleRow[]; note: string | null; withoutMoves: number[] } {
	const counted = members.filter(isCounted);
	const rows = TEAM_ROLES.map(({ key, label, description }): TeamRoleRow => ({
		key,
		label,
		description,
		by: counted.flatMap((m) => {
			const moves = movesWithRole(m.moves, key, generation);
			return moves.length > 0 ? [{ slot: m.slot, moves }] : [];
		}),
	}));
	const withoutMoves = counted.filter((m) => m.moves.length === 0).map((m) => m.slot);
	const missing = rows.filter((r) => r.by.length === 0).map((r) => r.label.toLowerCase());
	// With no moves anywhere every role is missing, which says nothing.
	const note = missing.length === 0 || withoutMoves.length === counted.length ? null : `No ${sentenceList(missing)}`;
	return { rows, note, withoutMoves };
}

function movesWithRole(moves: readonly MemberMove[], role: RoleKey, generation: number): string[] {
	return moves.filter((m) => moveRoles(m.key, generation).includes(role)).map((m) => m.label);
}

// --- Safe switch-ins ---

export interface SwitchInRow {
	slot: number;
	// Worst first, and the teammates that take it at under 1x, safest first.
	weaknesses: { type: TypeName; multiplier: number; teammates: number[] }[];
}

// For each member, who can come in on what it is weak to. A shared weakness
// counts the team; this is one member's way out.
export function safeSwitchIns(members: readonly TeamMemberState[], defence: readonly DefenceRow[]): { rows: SwitchInRow[]; note: string | null } {
	const counted = members.filter(isCounted);
	if (counted.length < 2) return { rows: [], note: null };
	const rows = counted.map(({ slot }): SwitchInRow => ({
		slot,
		weaknesses: defence
			.flatMap((row) => {
				const multiplier = row.multipliers[slot] ?? 1;
				if (multiplier <= 1) return [];
				const taken = counted
					.filter((m) => m.slot !== slot)
					.map((m) => ({ slot: m.slot, value: row.multipliers[m.slot] ?? 1 }))
					.filter((m) => m.value < 1)
					.sort((a, b) => a.value - b.value);
				return [{ type: row.type, multiplier, teammates: taken.map((m) => m.slot) }];
			})
			.sort((a, b) => b.multiplier - a.multiplier),
	}));
	const stuck = defence.filter((row) => rows.some((r) => r.weaknesses.some((w) => w.type === row.type && w.teammates.length === 0)));
	return { rows, note: stuck.length > 0 ? `No safe switch-in to ${typeList(stuck.map((r) => r.type))}` : null };
}

// --- Speed and bulk ---

export interface MemberStats {
	slot: number;
	speed: number;
	// Base HP with each defence, as one number on a base stat's scale: the
	// square root of their product, since damage taken falls with both.
	physicalBulk: number;
	specialBulk: number;
}

const SLOW_BELOW = 80;

// Fastest first.
export function speedAndBulk(members: readonly TeamMemberState[], generation: number): { rows: MemberStats[]; slow: number; slowBelow: number } {
	const rows = members.flatMap((m): MemberStats[] => {
		if (!isCounted(m) || !m.row) return [];
		const stats = resolveDatedStats(m.row.statsAllGens, generation);
		return [{
			slot: m.slot,
			speed: stats.speed,
			physicalBulk: Math.round(Math.sqrt(stats.hp * stats.defense)),
			specialBulk: Math.round(Math.sqrt(stats.hp * stats.specialDefense)),
		}];
	});
	rows.sort((a, b) => b.speed - a.speed);
	return { rows, slow: rows.filter((r) => r.speed < SLOW_BELOW).length, slowBelow: SLOW_BELOW };
}

// --- Every Pokémon of the generation ---

interface Judged {
	row: PokedexTableRow;
	types: string[];
	stats: StatBlock;
	// Per attacking type of the era, its multiplier.
	defence: ReadonlyMap<TypeName, number>;
}

// The fully evolved loaded Pokémon of the team's generation, each judged as a
// member with nothing set is: with its ability only where it has no choice.
function judgedPokemon(era: TypeChartEra, rows: readonly PokedexTableRow[], generation: number): Judged[] {
	// Many share a typing, so each typing's defence is worked out once.
	const defences = new Map<string, ReadonlyMap<TypeName, number>>();
	return rows
		.filter((row) => row.isFinalStage && !isLaterGeneration(row, generation))
		.map((row) => {
			const types = resolveDatedTypes(row.typesAllGens, generation);
			const abilities = resolveDatedAbilities(row.abilitiesAllGens, generation);
			const ability = abilities.length === 1 ? abilities[0].name : null;
			const key = `${types.join("/")}:${ability ?? ""}`;
			const defence = defences.get(key) ?? new Map(era.types.map((type) => [type, defendingMultiplier(era, type, types, ability, generation)]));
			defences.set(key, defence);
			return { row, types, stats: resolveDatedStats(row.statsAllGens, generation), defence };
		});
}

export interface HardToHit {
	checked: number;
	// Not hit super-effectively by any member, hardest first: the lowest best
	// multiplier, then the highest base stat total.
	rows: { row: PokedexTableRow; types: string[]; best: number }[];
	// Of those, the ones no type hits super-effectively: not the team's gap, so
	// they are named apart and left out of `rows`.
	noWeakness: PokedexTableRow[];
}

// null when no member counts on offence.
export function hardToHit(members: readonly TeamMemberState[], rows: readonly PokedexTableRow[], generation: number): HardToHit | null {
	const era = typeChartEra(generation);
	if (!era) return null;
	const attacks = members.flatMap((m) => (isCounted(m) && !m.offenceUncounted ? attacksOf(era, m, generation) : []));
	if (attacks.length === 0) return null;
	const judged = judgedPokemon(era, rows, generation);
	const safe = judged
		.map((p) => ({ ...p, best: bestAttack(attacks, (type) => p.defence.get(type) ?? 1)?.multiplier ?? 1 }))
		.filter((p) => p.best < 2);
	const neverWeak = (p: Judged) => [...p.defence.values()].every((value) => value < 2);
	return {
		checked: judged.length,
		rows: safe
			.filter((p) => !neverWeak(p))
			.sort((a, b) => a.best - b.best || totalStat(b.stats) - totalStat(a.stats))
			.map(({ row, types, best }) => ({ row, types, best })),
		noWeakness: safe.filter(neverWeak).map((p) => p.row),
	};
}

// --- Suggestions ---

type GapKind = "shared" | "unresisted" | "no-hit";

export interface Suggestion {
	row: PokedexTableRow;
	types: string[];
	// The slot it would take, or null to join a team with room.
	replaces: number | null;
	// The gaps it closes and opens, and the roles only the old member played.
	fixes: string[];
	adds: string[];
	loses: string[];
}

const GAP_WEIGHT: Record<GapKind, number> = { shared: 2, unresisted: 1, "no-hit": 1 };
const GAP_TEXT: Record<GapKind, (types: string) => string> = {
	shared: (types) => `Shared weakness to ${types}`,
	unresisted: (types) => `Nothing resists ${types}`,
	"no-hit": (types) => `No super-effective hit on ${types}`,
};
const GAP_KINDS: readonly GapKind[] = ["shared", "unresisted", "no-hit"];

// A role only the replaced member played outweighs any one gap.
const ROLE_WEIGHT = 2.5;
// A newcomer's base stat total may be at most this much below the one it
// replaces (or the team's average, joining).
const STAT_FLOOR = 0.9;
// Less than this is not worth a suggestion.
const MIN_GAIN = 2;
const SUGGESTIONS = 3;

interface Standing {
	defence: ReadonlyMap<TypeName, number>;
	// The types it hits super-effectively.
	hits: ReadonlySet<TypeName>;
}

// The team's gaps as "kind:type", by analyseTeam's own rules.
function gapsOf(era: TypeChartEra, team: readonly Standing[]): Set<string> {
	const gaps = new Set<string>();
	for (const type of era.types) {
		let weak = 0;
		let safe = 0;
		let hit = false;
		for (const { defence, hits } of team) {
			const value = defence.get(type) ?? 1;
			if (value > 1) weak++;
			else if (value < 1) safe++;
			hit ||= hits.has(type);
		}
		if (weak >= 2 && weak > safe) gaps.add(`shared:${type}`);
		if (safe === 0) gaps.add(`unresisted:${type}`);
		if (!hit) gaps.add(`no-hit:${type}`);
	}
	return gaps;
}

const difference = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].filter((gap) => !b.has(gap));
const weigh = (gaps: readonly string[]) => gaps.reduce((sum, gap) => sum + GAP_WEIGHT[gap.split(":")[0] as GapKind], 0);
const describeGaps = (gaps: readonly string[]) =>
	GAP_KINDS.flatMap((kind) => {
		const types = gaps.filter((gap) => gap.startsWith(`${kind}:`)).map((gap) => gap.slice(kind.length + 1));
		return types.length > 0 ? [GAP_TEXT[kind](typeList(types))] : [];
	});

// The generations suggestions can come from, and the rows left once `picked`
// narrows them. A row's generation is the one it first appeared in, so Alolan
// Muk is Gen 7's. As with browse's filter chips, none picked is all of them,
// and a pick this team isn't offered (kept from a later-generation team)
// doesn't count.
export function suggestionPool(
	rows: readonly PokedexTableRow[],
	generation: number,
	picked: readonly number[],
): { generations: number[]; rows: readonly PokedexTableRow[]; narrowed: boolean } {
	const generations = [...new Set(rows.filter((row) => !isLaterGeneration(row, generation)).map((row) => row.generationId))].sort((a, b) => a - b);
	const from = generations.filter((id) => picked.includes(id));
	const narrowed = from.length > 0;
	return { generations, rows: narrowed ? rows.filter((row) => from.includes(row.generationId)) : rows, narrowed };
}

// Up to three Pokémon that close more gaps than they open, best first, each of
// its own typing: joining a team with room (`places`), else in place of a
// member. A newcomer has no moves yet, so it is judged by its own types, and
// what it might learn is not promised. Legendary and mythical Pokémon are
// offered only to a team that has one.
export function suggestChanges(
	members: readonly TeamMemberState[],
	defence: readonly DefenceRow[],
	rows: readonly PokedexTableRow[],
	generation: number,
	places: number,
): Suggestion[] {
	const era = typeChartEra(generation);
	const counted = members.filter(isCounted);
	if (!era || counted.length === 0) return [];
	const hitsOf = (attacks: readonly Attack[]): ReadonlySet<TypeName> =>
		new Set(era.types.filter((type) => (bestAttack(attacks, (attacking) => typeMultiplier(era, attacking, type))?.multiplier ?? 0) >= 2));
	const team = counted.flatMap((member) =>
		member.row
			? [{
					member,
					standing: {
						defence: new Map(defence.map((row) => [row.type, row.multipliers[member.slot] ?? 1])),
						hits: hitsOf(member.offenceUncounted ? [] : attacksOf(era, member, generation)),
					},
					total: totalStat(resolveDatedStats(member.row.statsAllGens, generation)),
				}]
			: [],
	);
	if (team.length === 0) return [];
	const species = new Set(members.flatMap((m) => (m.row ? [m.row.dexNumber] : [])));
	const rare = team.some((m) => m.member.row?.rarity !== "normal");
	const candidates = judgedPokemon(era, rows, generation)
		.filter((p) => !species.has(p.row.dexNumber) && (rare || p.row.rarity === "normal"))
		.map((p) => ({ ...p, total: totalStat(p.stats), standing: { defence: p.defence, hits: hitsOf(stabAttacks(p.types)) } }));

	const before = gapsOf(era, team.map((m) => m.standing));
	const average = team.reduce((sum, m) => sum + m.total, 0) / team.length;
	const changes =
		members.length < places
			? [{ slot: null, kept: team, floor: average, lostRoles: [] as string[] }]
			: team.map((out) => {
					const kept = team.filter((m) => m !== out);
					const lostRoles = TEAM_ROLES.filter(
						({ key }) =>
							movesWithRole(out.member.moves, key, generation).length > 0 &&
							kept.every((m) => movesWithRole(m.member.moves, key, generation).length === 0),
					).map((role) => role.label);
					return { slot: out.member.slot, kept, floor: out.total, lostRoles };
				});

	const found = changes.flatMap(({ slot, kept, floor, lostRoles }) =>
		candidates
			.filter((c) => c.total >= floor * STAT_FLOOR)
			.map((c) => {
				const after = gapsOf(era, [...kept.map((m) => m.standing), c.standing]);
				const fixed = difference(before, after);
				const added = difference(after, before);
				return { c, slot, lostRoles, fixed, added, gain: weigh(fixed) - weigh(added) - ROLE_WEIGHT * lostRoles.length };
			})
			.filter((s) => s.gain >= MIN_GAIN),
	);
	found.sort((a, b) => b.gain - a.gain || b.c.total - a.c.total);

	const picked: typeof found = [];
	for (const option of found) {
		const typing = [...option.c.types].sort().join("/");
		const repeats = picked.some((p) => p.c.row.dexNumber === option.c.row.dexNumber || [...p.c.types].sort().join("/") === typing);
		if (!repeats) picked.push(option);
		if (picked.length === SUGGESTIONS) break;
	}
	return picked.map(({ c, slot, lostRoles, fixed, added }) => ({
		row: c.row,
		types: c.types,
		replaces: slot,
		fixes: describeGaps(fixed),
		adds: describeGaps(added),
		loses: lostRoles,
	}));
}
