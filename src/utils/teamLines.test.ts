import { describe, expect, it, vi } from "vitest";
import { fixturePack, FakePokeApiClient, MemoryCacheStore } from "../data/__fixtures__/fakes";
import { bundledPack } from "../data/bundledPack";
import { PokedexRepository } from "../data/PokedexRepository";
import { TeamLines } from "./teamLines";

// Over the committed pack, as the Team screen reads it.
const repository = new PokedexRepository(new FakePokeApiClient(), new MemoryCacheStore(), bundledPack);
const STARMIE = 121;
const STARYU = 120;
const CHARIZARD = 6;

describe("TeamLines", () => {
	it("lets a member learn what it learns itself, or what an earlier stage does, in that game only", () => {
		const lines = new TeamLines(repository);
		const learned = (id: number) => repository.getLearnset(id)?.some((m) => m.name === "bubble-beam" && m.versionGroup === "firered-leafgreen");
		// Staryu learns Bubble Beam in FireRed/LeafGreen; Starmie itself doesn't.
		expect([learned(STARYU), learned(STARMIE)]).toEqual([true, false]);
		expect(lines.canLearn(STARMIE, "bubble-beam", "firered-leafgreen")).toBe(true);
		// Its own, and one nothing in the line learns.
		expect(lines.canLearn(STARMIE, "surf", "firered-leafgreen")).toBe(true);
		expect(lines.canLearn(STARMIE, "flamethrower", "firered-leafgreen")).toBe(false);
		// Gen 1's games have no learnsets in the pack.
		expect(lines.canLearn(STARMIE, "surf", "red-blue")).toBe(false);
	});

	it("never gives a stage what only a later one learns", () => {
		const lines = new TeamLines(repository);
		expect(lines.canLearn(CHARIZARD, "wing-attack", "firered-leafgreen")).toBe(true);
		expect(lines.canLearn(4, "wing-attack", "firered-leafgreen")).toBe(false);
	});

	it("reads Male Basculegion's line from White-Striped Basculin, not the default Red-Striped", () => {
		const lines = new TeamLines(repository);
		const MALE_BASCULEGION = 902;
		expect(lines.preEvolutions(MALE_BASCULEGION).map((stage) => stage.id)).toEqual([10247]);
		const learns = (move: string) => lines.canLearn(MALE_BASCULEGION, move, "scarlet-violet");
		// Red-Striped learns these four, White-Striped none.
		expect(["final-gambit", "reversal", "taunt", "bubble-beam"].filter(learns)).toEqual([]);
		expect(learns("last-respects")).toBe(true);
	});

	it("lists the pre-evolutions first stage first, and none for a first stage or a Pokémon outside its own chain", () => {
		const lines = new TeamLines(repository);
		expect(lines.preEvolutions(CHARIZARD).map((stage) => stage.name)).toEqual(["charmander", "charmeleon"]);
		expect(lines.preEvolutions(STARYU)).toEqual([]);
		const strayed = new TeamLines({
			getLearnset: (id) => repository.getLearnset(id),
			getEvolutionChain: () => repository.getEvolutionChain(CHARIZARD),
		});
		expect(strayed.preEvolutions(STARYU)).toEqual([]);
	});

	it("reads each learnset and chain once", () => {
		const getLearnset = vi.fn((id: number) => repository.getLearnset(id));
		const getEvolutionChain = vi.fn((id: number) => repository.getEvolutionChain(id));
		const lines = new TeamLines({ getLearnset, getEvolutionChain });
		lines.canLearn(STARMIE, "surf", "emerald");
		lines.canLearn(STARMIE, "flamethrower", "emerald");
		expect(getLearnset.mock.calls).toEqual([[STARMIE], [STARYU]]);
		expect(getEvolutionChain.mock.calls).toEqual([[STARMIE]]);
	});

	it("fails for a Pokémon the pack has nothing of, rather than flag its every move", () => {
		const empty = new TeamLines(new PokedexRepository(new FakePokeApiClient(), new MemoryCacheStore(), fixturePack()));
		expect(() => empty.canLearn(STARMIE, "surf", "emerald")).toThrow("121");
	});
});
