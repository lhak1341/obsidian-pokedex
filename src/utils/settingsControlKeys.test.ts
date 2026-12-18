import { DEFAULT_FONT_ROLE_SETTINGS } from "@lhak/style/obsidian-helpers/font-roles";
import { describe, expect, it } from "vitest";
import type { PluginSettings } from "../data/types";
import { readControlValue, writeControlValue } from "./settingsControlKeys";

function settings(): PluginSettings {
	return {
		...DEFAULT_FONT_ROLE_SETTINGS,
		enabledGenerations: [1],
		spriteStyle: "official-artwork",
		gridDensity: "comfortable",
		defaultSortColumn: "id",
		visibleFields: ["hp"],
		cardFields: ["hp"],
		cardSizeByWidthClass: { narrow: "small", wide: "small" },
		useTypeIcons: false,
		useCategoryIcons: false,
		activeGen: 9,
		favoritePokemonIds: [25],
		reduceMotion: false,
		teamFolder: "Pokédex teams/",
		layoutByWidthClass: { narrow: "card", wide: "table" },
	};
}

describe("readControlValue", () => {
	it("shows activeGen as the dropdown's string key", () => {
		expect(readControlValue(settings(), "activeGen")).toBe("9");
	});

	it("passes other values through", () => {
		expect(readControlValue(settings(), "teamFolder")).toBe("Pokédex teams/");
		expect(readControlValue(settings(), "useTypeIcons")).toBe(false);
	});

	it("throws on an unknown key", () => {
		expect(() => readControlValue(settings(), "activGen")).toThrow(/unknown setting key "activGen"/);
	});

	it("throws on a Local preference key", () => {
		expect(() => readControlValue(settings(), "favoritePokemonIds")).toThrow(/unknown setting key/);
	});
});

describe("writeControlValue", () => {
	it("stores activeGen as a number", () => {
		const s = settings();
		writeControlValue(s, "activeGen", "3");
		expect(s.activeGen).toBe(3);
	});

	it("trims a custom font family but stores the Team folder as typed", () => {
		const s = settings();
		writeControlValue(s, "fontHeadingCustom", "  Fira Sans ");
		writeControlValue(s, "teamFolder", " Games/Teams/ ");
		expect(s.fontHeadingCustom).toBe("Fira Sans");
		expect(s.teamFolder).toBe(" Games/Teams/ ");
	});

	it("writes in place, keeping the Local preferences", () => {
		const s = settings();
		writeControlValue(s, "gridDensity", "compact");
		expect(s.gridDensity).toBe("compact");
		expect(s.favoritePokemonIds).toEqual([25]);
	});

	it("asks for a cache status refresh only after a Sprite style change", () => {
		expect(writeControlValue(settings(), "spriteStyle", "home").refreshCacheStatuses).toBe(true);
		expect(writeControlValue(settings(), "gridDensity", "compact").refreshCacheStatuses).toBe(false);
	});

	it("asks for a visibility refresh only after a font source change", () => {
		for (const key of ["fontHeading", "fontBody", "fontMono"]) {
			expect(writeControlValue(settings(), key, "custom").refreshVisibility).toBe(true);
		}
		expect(writeControlValue(settings(), "fontHeadingCustom", "x").refreshVisibility).toBe(false);
		expect(writeControlValue(settings(), "spriteStyle", "home").refreshVisibility).toBe(false);
	});

	it("throws on a Local preference key and writes nothing", () => {
		const s = settings();
		expect(() => writeControlValue(s, "favoritePokemonIds", [])).toThrow(/unknown setting key/);
		expect(s.favoritePokemonIds).toEqual([25]);
	});
});
