import type { TypeName } from "./constants";

// The abilities that change a defender's type matchups (CONTEXT.md "Team
// analysis"), hand-kept and dated by generation: each row is one effect and
// the first generation it worked that way, and it keeps working from then
// on. Gens 1-2 had no abilities. defenceAbilities.test.ts diffs every
// generation against Showdown's battle code.
//
// Only what follows from the attacking type alone is here. Left out: an
// effect gated on a status, weather, HP or a move's own flags (Fluffy's
// contact halving, Flash Fire while frozen in Gen 4), the ally-side and
// redirect parts (Lightning Rod and Storm Drain only redirected through Gen
// 4, so their immunities start at Gen 5), and abilities that change offence.

export type DefenceEffect =
	// The attacking type does nothing.
	| { kind: "immune"; type: TypeName }
	// The attacking type's damage times `factor` (Thick Fat's 0.5, Dry Skin's
	// Fire 1.25, Fluffy's Fire 2).
	| { kind: "scale"; type: TypeName; factor: number }
	// A super-effective hit times `factor` (Filter, Solid Rock, Prism Armor).
	| { kind: "super-effective"; factor: number }
	// Only a super-effective hit lands.
	| { kind: "wonder-guard" };

export interface DefenceAbilityRow {
	// The PokeAPI ability name.
	ability: string;
	from: number;
	effect: DefenceEffect;
}

export const DEFENCE_ABILITIES: readonly DefenceAbilityRow[] = [
	{ ability: "levitate", from: 3, effect: { kind: "immune", type: "ground" } },
	{ ability: "flash-fire", from: 3, effect: { kind: "immune", type: "fire" } },
	{ ability: "volt-absorb", from: 3, effect: { kind: "immune", type: "electric" } },
	{ ability: "water-absorb", from: 3, effect: { kind: "immune", type: "water" } },
	{ ability: "lightning-rod", from: 5, effect: { kind: "immune", type: "electric" } },
	{ ability: "storm-drain", from: 5, effect: { kind: "immune", type: "water" } },
	{ ability: "motor-drive", from: 4, effect: { kind: "immune", type: "electric" } },
	{ ability: "dry-skin", from: 4, effect: { kind: "immune", type: "water" } },
	{ ability: "dry-skin", from: 4, effect: { kind: "scale", type: "fire", factor: 1.25 } },
	{ ability: "sap-sipper", from: 5, effect: { kind: "immune", type: "grass" } },
	{ ability: "earth-eater", from: 9, effect: { kind: "immune", type: "ground" } },
	{ ability: "well-baked-body", from: 9, effect: { kind: "immune", type: "fire" } },
	{ ability: "wonder-guard", from: 3, effect: { kind: "wonder-guard" } },
	{ ability: "thick-fat", from: 3, effect: { kind: "scale", type: "fire", factor: 0.5 } },
	{ ability: "thick-fat", from: 3, effect: { kind: "scale", type: "ice", factor: 0.5 } },
	{ ability: "heatproof", from: 4, effect: { kind: "scale", type: "fire", factor: 0.5 } },
	{ ability: "water-bubble", from: 7, effect: { kind: "scale", type: "fire", factor: 0.5 } },
	{ ability: "fluffy", from: 7, effect: { kind: "scale", type: "fire", factor: 2 } },
	{ ability: "purifying-salt", from: 9, effect: { kind: "scale", type: "ghost", factor: 0.5 } },
	{ ability: "filter", from: 4, effect: { kind: "super-effective", factor: 0.75 } },
	{ ability: "solid-rock", from: 4, effect: { kind: "super-effective", factor: 0.75 } },
	{ ability: "prism-armor", from: 7, effect: { kind: "super-effective", factor: 0.75 } },
];

// The ability's effects in `generation`: none for an ability the table
// doesn't hold, and none before the generation an effect starts.
export function defenceAbilityEffects(ability: string, generation: number): DefenceEffect[] {
	return DEFENCE_ABILITIES.filter((row) => row.ability === ability && row.from <= generation).map((row) => row.effect);
}

// One effect as a short code, the way the game-data fixture writes it.
export function describeDefenceEffect(effect: DefenceEffect): string {
	switch (effect.kind) {
		case "immune":
			return `immune:${effect.type}`;
		case "scale":
			return `scale:${effect.type}:${effect.factor}`;
		case "super-effective":
			return `super-effective:${effect.factor}`;
		case "wonder-guard":
			return "wonder-guard";
	}
}

// A defender's type multiplier against `attacking` after its ability's
// effects: an immunity makes it 0, Wonder Guard makes anything short of
// super-effective 0, a scale multiplies its type, and a super-effective
// reduction applies only above 1x (judged on the types alone).
export function applyDefenceEffects(multiplier: number, attacking: TypeName, effects: readonly DefenceEffect[]): number {
	let result = multiplier;
	for (const effect of effects) {
		if (effect.kind === "immune" && effect.type === attacking) result = 0;
		else if (effect.kind === "wonder-guard" && multiplier <= 1) result = 0;
		else if (effect.kind === "scale" && effect.type === attacking) result *= effect.factor;
		else if (effect.kind === "super-effective" && multiplier > 1) result *= effect.factor;
	}
	return result;
}
