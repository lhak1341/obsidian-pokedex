import { describe, expect, it } from "vitest";
import { imagePath } from "./cachePaths";

describe("cachePaths", () => {
	it("builds an image path for each suffix", () => {
		expect(imagePath(4, "sprite")).toBe("images/4-sprite.png");
		expect(imagePath(4, "artwork")).toBe("images/4-artwork.png");
		expect(imagePath(4, "shiny")).toBe("images/4-shiny.png");
		expect(imagePath(4, "shiny-artwork")).toBe("images/4-shiny-artwork.png");
	});

	it("builds an image path from a variety name", () => {
		expect(imagePath("charizard-mega-x", "artwork")).toBe("images/charizard-mega-x-artwork.png");
	});
});
