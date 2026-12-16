import { describe, expect, it } from "vitest";
import { closestAbility } from "./abilityNames";

// Values as readTeamNote reads them: "Statik" comes through as statik.
const suggested = (written: string) => closestAbility(written)?.name ?? null;

describe("closestAbility", () => {
	it("suggests the closest ability in the whole table, by its PokeAPI and English names", () => {
		expect(closestAbility("statik")).toEqual({ name: "static", label: "Static" });
		expect(suggested("thick-fatt")).toBe("thick-fat");
		expect(suggested("levitat")).toBe("levitate");
	});

	it("suggests nothing for a name under five letters", () => {
		// One typo from Damp, but a four-letter name allows none.
		expect(suggested("damq")).toBeNull();
	});

	it("never guesses which As One a bare one or a typo of it means", () => {
		expect(suggested("as-one")).toBeNull();
		expect(suggested("As One")).toBeNull();
		expect(suggested("as-onee")).toBeNull();
		// Each rider's slug still suggests itself.
		expect(suggested("as-one-glastrer")).toBe("as-one-glastrier");
	});
});
