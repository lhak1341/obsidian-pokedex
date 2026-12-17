import { describe, expect, it } from "vitest";
import { FIXED_DAMAGE_MOVE_NAMES, typeChartUse } from "./fixedDamageMoves";
import { findMove } from "./moveNames";

describe("fixedDamageMoves", () => {
	it("names every move as PokeAPI does, so a lookup by its key finds it", () => {
		expect(FIXED_DAMAGE_MOVE_NAMES.filter((name) => findMove(name)?.name !== name)).toEqual([]);
	});

	it("tells a fixed-damage move from one that only lists no power", () => {
		expect(typeChartUse("seismic-toss", 9)).toBe("immunity-only");
		expect(typeChartUse("fissure", 1)).toBe("immunity-only");
		expect(typeChartUse("seismic-toss", 1)).toBe("none");
		expect(typeChartUse("low-kick", 9)).toBe("chart");
		expect(typeChartUse("gyro-ball", 9)).toBe("chart");
	});
});
