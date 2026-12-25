import { describe, expect, it } from "vitest";
import { compressPart } from "../../scripts/compress-pack";
import { type CompressedPack, DataPack } from "./DataPack";
import { PACK_PARTS } from "./packParts";

const ABILITIES = [
	{ name: "levitate", label: "Levitate", description: "Evades Ground moves." },
	// Outside ASCII, a line break inside a text, and one with no description.
	{ name: "poke-ball", label: "Pokémon’s 図鑑", description: "One line.\nAnother." },
	{ name: "as-one", label: "As One", description: null },
];
const lines = (records: readonly unknown[]) => records.map((record) => `${JSON.stringify(record)}\n`).join("");

// Every part but abilities is text that can't be inflated.
function packOfAbilities(records: readonly unknown[] = ABILITIES): DataPack {
	const broken = Object.fromEntries(PACK_PARTS.map((part) => [part, "not a deflate stream"])) as CompressedPack;
	return new DataPack({ ...broken, abilities: compressPart(lines(records)) });
}

describe("DataPack", () => {
	it("gives back a part's records as they were compressed", () => {
		expect(packOfAbilities().records("abilities")).toEqual(ABILITIES);
	});

	it("decodes only the part asked for", () => {
		const pack = packOfAbilities();
		expect(pack.records("abilities").length).toBe(3);
		expect(() => pack.records("rows")).toThrow();
	});

	it("keeps a part once decoded", () => {
		const pack = packOfAbilities();
		expect(pack.records("abilities")).toBe(pack.records("abilities"));
	});
});
