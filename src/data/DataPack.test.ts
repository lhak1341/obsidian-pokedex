import { describe, expect, it, vi } from "vitest";
import { compressPart } from "../../scripts/compress-pack";
import { type CompressedPack, DataPack } from "./DataPack";
import { PACK_PARTS, type PackParts } from "./packParts";

const ABILITIES = [
	{ name: "levitate", label: "Levitate", description: "Evades Ground moves." },
	// Outside ASCII, a line break inside a text, and one with no description.
	{ name: "poke-ball", label: "Pokémon’s 図鑑", description: "One line.\nAnother." },
	{ name: "as-one", label: "As One", description: null },
];
const lines = (records: readonly unknown[]) => records.map((record) => `${JSON.stringify(record)}\n`).join("");

// Every other part is text that can't be inflated.
function packOf(part: keyof PackParts, records: readonly unknown[]): DataPack {
	const broken = Object.fromEntries(PACK_PARTS.map((p) => [p, "not a deflate stream"])) as CompressedPack;
	return new DataPack({ ...broken, [part]: compressPart(lines(records)) }, {});
}
const packOfAbilities = () => packOf("abilities", ABILITIES);

const GROWTH = ["mew", "emerald", { machine: ["cut"] }];
const LEARNSETS = [
	["mewtwo", "emerald", { "level-up": ["confusion", [11, "barrier"]] }],
	GROWTH,
	["mew", "platinum", { "level-up": [[10, "pound"]] }],
	["mime-jr", "platinum", { egg: ["mimic"] }],
];

describe("DataPack", () => {
	it("gives back a part's records as they were compressed", () => {
		expect(packOfAbilities().records("abilities")).toEqual(ABILITIES);
	});

	it("decodes only the part asked for", () => {
		const pack = packOfAbilities();
		expect(pack.records("abilities").length).toBe(3);
		expect(() => pack.records("rows")).toThrow();
	});

	it("gives one Pokémon's records of a part by its whole name", () => {
		const pack = packOf("learnsets", LEARNSETS);
		expect(pack.recordsNamed("learnsets", "mewtwo")).toEqual([LEARNSETS[0]]);
		expect(pack.recordsNamed("learnsets", "mew")).toEqual([GROWTH, LEARNSETS[2]]);
		expect(pack.recordsNamed("learnsets", "mime-jr")).toEqual([LEARNSETS[3]]);
		expect(pack.recordsNamed("learnsets", "mime")).toEqual([]);
	});

	it("parses only that Pokémon's lines, and unpacks the part once", () => {
		const compressed = { learnsets: compressPart(`["mew","emerald",{}]\n["mewtwo", not JSON\n`) };
		const read = vi.fn(() => compressed.learnsets);
		const pack = new DataPack(Object.defineProperty({} as CompressedPack, "learnsets", { get: read }), {});
		expect(pack.recordsNamed("learnsets", "mew")).toEqual([["mew", "emerald", {}]]);
		expect(pack.recordsNamed("learnsets", "mew")).toEqual([["mew", "emerald", {}]]);
		expect(read).toHaveBeenCalledTimes(1);
		expect(() => pack.records("learnsets")).toThrow();
	});

	it("keeps a part once decoded", () => {
		const pack = packOfAbilities();
		expect(pack.records("abilities")).toBe(pack.records("abilities"));
	});
});
