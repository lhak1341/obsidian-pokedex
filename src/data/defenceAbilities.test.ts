import { describe, expect, it } from "vitest";
import references from "./__fixtures__/ability-references-2026-12.json";
import { DEFENCE_ABILITIES, defenceAbilityEffects, describeDefenceEffect } from "./defenceAbilities";

// The hand-kept table of matchup-changing abilities diffed, every ability in
// every generation from 3, against game data written independently of it:
// Showdown's battle code at the commit the fixture records (read 2026-12-15).
// The fixture was extracted from the handlers, not retyped: an `onTryHit`
// that returns null on `move.type === 'X'` is an immunity to X (Levitate's
// is `isGrounded` in sim/pokemon.ts); Wonder Guard's `runEffectiveness(move)
// <= 0` lets only super-effective hits through; an `onSourceModifyAtk`,
// `onSourceModifySpA`, `onSourceBasePower` or `onSourceModifyDamage` that
// `chainModify`s on a move type scales that type, and one that checks
// `typeMod > 0` scales super-effective hits. A generation reads the base
// definition with each gen mod from gen8 down to it laid over (Showdown's
// own inheritance: Lightning Rod's and Storm Drain's immunities are removed
// in gen4 and so in gen3), and an ability is absent before its `num`'s
// generation (sim/dex-abilities.ts). Fluffy's contact halving and every
// condition on a status, weather or a move are not type matchups.
// Result on 2026-12-15: no disagreement in any generation.
describe("defence abilities against game data", () => {
	const theirs = (generation: number) =>
		references.effects
			.filter(([, gen]) => gen === generation)
			.map(([ability, , effect]) => `${String(ability)} ${String(effect)}`)
			.sort();
	const ours = (generation: number) =>
		DEFENCE_ABILITIES.flatMap(({ ability }) => ability)
			.filter((ability, i, all) => all.indexOf(ability) === i)
			.flatMap((ability) => defenceAbilityEffects(ability, generation).map((effect) => `${ability} ${describeDefenceEffect(effect)}`))
			.sort();

	for (let generation = 3; generation <= 9; generation++) {
		it(`matches ${references.source} in Gen ${generation}`, () => {
			expect(ours(generation)).toEqual(theirs(generation));
		});
	}

	it("names every ability the way PokeAPI does", () => {
		const names = new Set(DEFENCE_ABILITIES.map((a) => a.ability));
		expect([...names].sort()).toEqual(Object.keys(references.abilities).sort());
	});

	it("has no ability effect before Gen 3, which had no abilities", () => {
		expect(defenceAbilityEffects("levitate", 2)).toEqual([]);
		expect(defenceAbilityEffects("levitate", 3).length).toBe(1);
	});
});
