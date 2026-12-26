import { afterEach, expect, it, vi } from "vitest";
import { DataPack } from "./DataPack";

afterEach(() => vi.restoreAllMocks());

// Every module that reads the pack for itself is part of main.js, so one that
// read it on import would unpack a part each time the plugin loads.
it("is unpacked at the first lookup, never by importing one", async () => {
	const records = vi.spyOn(DataPack.prototype, "records");
	vi.resetModules();
	// The class the fresh modules get is a fresh one too, unless kept.
	vi.doMock("./DataPack", () => ({ DataPack }));
	const [moves, abilities, items, pokemon, chart] = await Promise.all([
		import("./moveNames"), import("./abilityNames"), import("./holdableItems"), import("./pokemonNames"), import("./typeChart"), import("./itemNames"),
	]);
	expect(records.mock.calls).toEqual([]);
	moves.findMove("Surf");
	abilities.findAbility("Levitate");
	items.findHoldableItem("Leftovers");
	pokemon.knownGeneration("pikachu");
	chart.typeChartEra(1);
	expect([...new Set(records.mock.calls.map(([part]) => part))]).toEqual(["moves", "abilities", "items", "rows", "typeChart"]);
});
