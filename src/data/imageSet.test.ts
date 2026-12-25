import { describe, expect, it } from "vitest";
import { imageField, imageUrl, largeImageSuffixes, portraitRenderFor } from "./imageSet";

describe("imageSet", () => {
	// HOME fills the artwork slots, so each style loads one bundle.
	it("fills the same bundle fields for either render", () => {
		const fields = ["artwork", "shiny", "shinyArtwork"];
		expect(largeImageSuffixes("official-artwork").map(imageField)).toEqual(fields);
		expect(largeImageSuffixes("home").map(imageField)).toEqual(fields);
		expect(imageField("sprite")).toBe("sprite");
	});

	it("names each image's own folder on PokeAPI's host", () => {
		const base = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
		expect(imageUrl(1, "sprite")).toBe(`${base}/1.png`);
		expect([...largeImageSuffixes("official-artwork"), ...largeImageSuffixes("home")].map((suffix) => imageUrl(1, suffix))).toEqual([
			`${base}/other/official-artwork/1.png`, `${base}/shiny/1.png`, `${base}/other/official-artwork/shiny/1.png`,
			`${base}/other/home/1.png`, `${base}/shiny/1.png`, `${base}/other/home/shiny/1.png`,
		]);
	});

	it("reads the HOME render only for the HOME style; sprite style keeps artwork", () => {
		expect(portraitRenderFor("home")).toBe("home");
		expect(portraitRenderFor("official-artwork")).toBe("official-artwork");
		expect(portraitRenderFor("sprite")).toBe("official-artwork");
	});
});
