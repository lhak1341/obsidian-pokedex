import { describe, expect, it } from "vitest";
import { findMove } from "./moveNames";
import { averageHits, MULTI_HIT_MOVE_NAMES } from "./multiHitMoves";

describe("averageHits", () => {
	it("names every move as PokeAPI does", () => {
		expect(MULTI_HIT_MOVE_NAMES.filter((name) => findMove(name)?.name !== name)).toEqual([]);
	});

	it("is 1 for a move that hits once", () => {
		expect(averageHits("bullet-seed")).toBe(3);
		expect(averageHits("tackle")).toBe(1);
	});
});
