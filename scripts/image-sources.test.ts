import { describe, expect, it } from "vitest";
import { ALL_IMAGE_SUFFIXES, imageRequests } from "./image-sources";
import { bulbasaur } from "./pokeapi-fixtures";

const { sprites } = bulbasaur;
const artwork = sprites.other?.["official-artwork"];
const requested = (...args: Parameters<typeof imageRequests>) => imageRequests(...args).map((r) => [r.suffix, r.url, r.relPath]);

describe("imageRequests", () => {
	it("lists every suffix by default", () => {
		expect([...ALL_IMAGE_SUFFIXES].sort()).toEqual(["artwork", "home", "shiny", "shiny-artwork", "shiny-home", "sprite"]);
	});

	it("gives each suffix its sprites field and cache path", () => {
		expect(requested(1, sprites, ["sprite", "shiny", "artwork", "shiny-artwork"])).toEqual([
			["sprite", sprites.front_default, "images/1-sprite.png"],
			["shiny", sprites.front_shiny, "images/1-shiny.png"],
			["artwork", artwork?.front_default, "images/1-artwork.png"],
			["shiny-artwork", artwork?.front_shiny, "images/1-shiny-artwork.png"],
		]);
	});

	it("reads the HOME render under its own cache paths", () => {
		const withHome = { ...sprites, other: { ...sprites.other, home: { front_default: "home.png", front_shiny: "home-shiny.png" } } };
		expect(requested("charizard-mega-x", withHome, ["home", "shiny-home"])).toEqual([
			["home", "home.png", "images/charizard-mega-x-home.png"],
			["shiny-home", "home-shiny.png", "images/charizard-mega-x-shiny-home.png"],
		]);
	});

	it("falls back to official artwork where a form has no HOME render, and to null without either", () => {
		const noHome = { ...sprites, other: { ...sprites.other, home: null } };
		expect(imageRequests(1, noHome, ["home", "shiny-home"]).map((r) => r.url)).toEqual([artwork?.front_default, artwork?.front_shiny]);
		expect(imageRequests(1, { ...sprites, other: undefined }).filter((r) => r.url === null)).toHaveLength(4);
	});
});
