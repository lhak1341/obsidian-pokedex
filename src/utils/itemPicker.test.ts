import { describe, expect, it } from "vitest";
import { holdableItems } from "../data/holdableItems";
import { ITEM_GROUP_OF_CATEGORY, resolveItemPicker } from "./itemPicker";

const names = (generation: number, query = "") =>
	resolveItemPicker(generation, query).groups.flatMap((g) => g.items.map((i) => i.name));

describe("resolveItemPicker", () => {
	it("offers only items that exist in the team's generation", () => {
		expect(names(4).includes("choice-scarf")).toBe(true);
		expect(names(4).includes("covert-cloak")).toBe(false);
		expect(names(9).includes("covert-cloak")).toBe(true);
		expect(names(1)).toEqual([]);
	});

	it("searches by the name as the game prints it or as PokeAPI writes it", () => {
		expect(names(9, "choice")).toEqual(["choice-band", "choice-scarf", "choice-specs"]);
		expect(names(9, "Choice Scarf")).toEqual(["choice-scarf"]);
		expect(names(9, "choice-scarf")).toEqual(["choice-scarf"]);
		expect(names(9, "  leftovers ")).toEqual(["leftovers"]);
		expect(names(9, "leek")).toEqual(["stick"]);
		expect(names(9, "stick").includes("stick")).toBe(true);
		expect(names(9, "zzz")).toEqual([]);
	});

	it("groups items in a fixed order, each by name, and drops an empty group", () => {
		const view = resolveItemPicker(7, "");
		expect(view.groups.map((g) => g.label)).toEqual(["Held items", "Type boosters", "Berries", "Species items", "Mega Stones", "Z-Crystals"]);
		const held = view.groups[0]?.items.map((i) => i.label) ?? [];
		expect(held).toEqual([...held].sort((a, b) => a.localeCompare(b)));
		expect(resolveItemPicker(5, "").groups.some((g) => g.label === "Z-Crystals")).toBe(false);
		expect(resolveItemPicker(9, "sitrus").groups.map((g) => g.label)).toEqual(["Berries"]);
	});

	it("puts every holdable item's category in a group", () => {
		const categories = new Set([...holdableItems().values()].map((item) => item.category));
		for (const category of categories) expect(category in ITEM_GROUP_OF_CATEGORY, category).toBe(true);
		const offered = resolveItemPicker(9, "").groups.reduce((n, g) => n + g.items.length, 0);
		expect(offered).toBe(holdableItems().size);
	});
});
