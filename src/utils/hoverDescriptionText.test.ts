import { describe, expect, it } from "vitest";
import { describeForHover } from "./hoverDescriptionText";

describe("describeForHover", () => {
	it("returns the text", () => {
		expect(describeForHover("Raises Speed.")).toBe("Raises Speed.");
	});

	it("rewrites Pokédollars to the ₱ sign", () => {
		expect(describeForHover("Sell for 5000 Pokédollars.")).toBe("Sell for ₱5000.");
	});

	it("treats null and empty text as missing", () => {
		expect(describeForHover(null)).toBe("No description available.");
		expect(describeForHover("")).toBe("No description available.");
	});
});
