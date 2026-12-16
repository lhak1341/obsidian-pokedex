import { describe, expect, it } from "vitest";
import { fitItemImage } from "./itemImage";

describe("fitItemImage", () => {
	it("scales a pixel icon's opaque box to fill the box, centred on it, drawn pixelated", () => {
		// Leftovers-like: 24x20 of ink at (3, 5) in a 30px canvas, into 24px.
		const fit = fitItemImage({ x: 3, y: 5, width: 24, height: 20, canvasWidth: 30, canvasHeight: 30 }, 24);

		expect(fit).toEqual({ left: -3, top: -3, width: 30, height: 30, pixelated: true });
	});

	it("scales artwork down by its longer side, centred on its ink, drawn smoothed", () => {
		// Covert Cloak: 98x138 of ink at (31, 11) in a 160px canvas, into 23px.
		const fit = fitItemImage({ x: 31, y: 11, width: 98, height: 138, canvasWidth: 160, canvasHeight: 160 }, 23);

		expect(fit.width).toBeCloseTo(26.667, 3);
		expect(fit.height).toBeCloseTo(26.667, 3);
		expect(fit.left).toBeCloseTo(-1.833, 3);
		expect(fit.top).toBeCloseTo(-1.833, 3);
		expect(fit.pixelated).toBe(false);
	});

	it("scales a small icon up to fill the box", () => {
		// Pass Orb: 10x10 of ink centred in a 30px canvas, into 20px.
		const fit = fitItemImage({ x: 10, y: 10, width: 10, height: 10, canvasWidth: 30, canvasHeight: 30 }, 20);

		expect(fit).toEqual({ left: -20, top: -20, width: 60, height: 60, pixelated: true });
	});
});
