import { describe, expect, it } from "vitest";
import references from "./__fixtures__/type-chart-references-2026-12.json";
import { typeChartEra, typeMultiplier } from "./typeChart";

// The generated chart (PokeAPI's damage relations) diffed, every pair of every
// era, against game data that shares nothing with PokeAPI. The fixture holds
// each source's non-1x matchups as [attacking, defending, multiplier], with the
// repository, file and commit it was read from (2026-12-15):
// - pret/pokered and pret/pokecrystal `data/types/type_matchups.asm`: each
//   `db ATTACKER, DEFENDER, EFFECT` line (SUPER_EFFECTIVE 2, NOT_VERY_EFFECTIVE
//   0.5, NO_EFFECT 0), Crystal's post-Foresight Normal/Fighting -> Ghost lines
//   included. PSYCHIC_TYPE is psychic.
// - pret/pokeemerald `src/battle_main.c` `gTypeEffectiveness`: each
//   `TYPE_A, TYPE_B, TYPE_MUL_*` triple, skipping the FORESIGHT and ENDTABLE
//   separator rows.
// - Showdown `data/typechart.ts`: each defending type's `damageTaken`
//   (1 weak 2x, 2 resists 0.5x, 3 immune 0x), capitalised keys only (the
//   lowercase ones are status and weather immunities), Stellar dropped. Gens
//   4-5 apply the gen6 then gen5 mods' overrides over it (gen4 has none) and
//   drop Fairy, which the gen5 mod marks nonstandard.
// Result on 2026-12-15: no disagreement in any generation.
describe("type chart against game data", () => {
	for (const reference of references.sources) {
		for (const generation of reference.generations) {
			it(`matches ${reference.source} in Gen ${generation}`, () => {
				const era = typeChartEra(generation);
				if (!era) throw new Error(`no type chart era holds Gen ${generation}`);
				expect(era.types).toEqual(reference.types);

				const theirs = new Map<string, number>();
				for (const [attacking, defending, multiplier] of reference.matchups) {
					theirs.set(`${String(attacking)}>${String(defending)}`, Number(multiplier));
				}
				const disagreements: string[] = [];
				for (const attacking of era.types) {
					for (const defending of era.types) {
						const ours = typeMultiplier(era, attacking, defending);
						const expected = theirs.get(`${attacking}>${defending}`) ?? 1;
						if (ours !== expected) disagreements.push(`${attacking} -> ${defending}: ours ${ours}, theirs ${expected}`);
					}
				}
				expect(disagreements).toEqual([]);
			});
		}
	}
});
