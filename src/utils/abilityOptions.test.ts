import { describe, expect, it } from "vitest";
import { makeActiveGenRow } from "../data/__fixtures__/rows";
import { filterAndOrderAbilityOptions, offeredAbilities } from "./abilityOptions";

describe("offeredAbilities", () => {
	const rows = [makeActiveGenRow({ abilities: ["overgrow", "chlorophyll"] }), makeActiveGenRow({ id: 4, abilities: ["blaze"] })];

	it("lists every ability the rows have, once and sorted", () => {
		expect(offeredAbilities([...rows, makeActiveGenRow({ id: 2, abilities: ["overgrow"] })], [])).toEqual(["blaze", "chlorophyll", "overgrow"]);
	});

	it("keeps a selected ability that no row has, so its chip stays until turned off", () => {
		expect(offeredAbilities(rows, ["levitate"])).toEqual(["blaze", "chlorophyll", "levitate", "overgrow"]);
	});
});

describe("filterAndOrderAbilityOptions", () => {
	it("passes every option through unchanged when search is empty and nothing is selected", () => {
		expect(filterAndOrderAbilityOptions(["Overgrow", "Chlorophyll", "Blaze"], "", [])).toEqual([
			"Overgrow", "Chlorophyll", "Blaze",
		]);
	});

	it("narrows to a case-insensitive substring match", () => {
		expect(filterAndOrderAbilityOptions(["Overgrow", "Chlorophyll", "Blaze"], "OVER", [])).toEqual(["Overgrow"]);
	});

	it("bubbles a selected ability to the front, keeping the rest in their original relative order", () => {
		expect(filterAndOrderAbilityOptions(["Overgrow", "Chlorophyll", "Blaze"], "", ["Chlorophyll"])).toEqual([
			"Chlorophyll", "Overgrow", "Blaze",
		]);
	});

	it("excludes a selected ability that no longer matches the search text", () => {
		expect(filterAndOrderAbilityOptions(["Overgrow", "Chlorophyll", "Blaze"], "over", ["Chlorophyll"])).toEqual([
			"Overgrow",
		]);
	});
});
