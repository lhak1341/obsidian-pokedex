import { expect, it } from "vitest";
import { itemMatches, itemText } from "./itemNames";

it("names a wild held item as the game does, holdable by a Team member or not", () => {
	expect(["stick", "kings-rock", "up-grade", "never-melt-ice", "pretty-wing"].map(itemText)).toEqual([
		"Leek", "King’s Rock", "Upgrade", "Never-Melt Ice", "Pretty Feather",
	]);
});

it("reads an evolution's item the pack has no record of as its slug's words", () => {
	expect(itemText("fire-stone")).toBe("Fire Stone");
});

it("finds an item by its shown name or its PokeAPI name", () => {
	expect(itemMatches("stick", "leek")).toBe(true);
	expect(itemMatches("stick", "stick")).toBe(true);
	expect(itemMatches("stick", "rock")).toBe(false);
});
