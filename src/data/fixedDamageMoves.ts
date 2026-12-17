// The damaging moves whose damage never takes the type chart's multiplier:
// a set amount (Seismic Toss), a share of HP (Super Fang), damage given back
// (Counter) and one-hit KOs (Fissure). Hand-kept, since PokeAPI marks them
// only by having no power, which Low Kick and Gyro Ball, which do take it,
// have too. Checked 2026-12 against Showdown's data/moves.ts (`damage`,
// `damageCallback`, `ohko`); Bide, which Showdown writes in code, is added by
// hand.
//
// An immune type still takes nothing. Sheer Cold's later rule that Ice types
// are immune isn't modelled.
const FIXED_DAMAGE_MOVES: ReadonlySet<string> = new Set([
	"seismic-toss",
	"night-shade",
	"sonic-boom",
	"dragon-rage",
	"psywave",
	"super-fang",
	"natures-madness",
	"ruination",
	"guardian-of-alola",
	"endeavor",
	"final-gambit",
	"counter",
	"mirror-coat",
	"metal-burst",
	"comeuppance",
	"bide",
	"fissure",
	"guillotine",
	"horn-drill",
	"sheer-cold",
]);

// In Gen 1 these hit an immune type too (Seismic Toss on Ghost): Showdown's
// data/mods/gen1/moves.ts, `ignoreImmunity`.
const IGNORED_IMMUNITY_IN_GEN_1: ReadonlySet<string> = new Set(["seismic-toss", "night-shade", "sonic-boom", "super-fang", "counter"]);

// How a move's damage reads the type chart in a generation: "chart" is the
// normal case, "immunity-only" is 1x unless the type is immune, and "none" is
// always 1x. `move` is the PokeAPI name.
export type TypeChartUse = "chart" | "immunity-only" | "none";

export function typeChartUse(move: string, generation: number): TypeChartUse {
	if (!FIXED_DAMAGE_MOVES.has(move)) return "chart";
	return generation === 1 && IGNORED_IMMUNITY_IN_GEN_1.has(move) ? "none" : "immunity-only";
}

export const FIXED_DAMAGE_MOVE_NAMES: readonly string[] = [...FIXED_DAMAGE_MOVES];
