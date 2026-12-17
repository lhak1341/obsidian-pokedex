import { describe, expect, it } from "vitest";
import { shownTeamTab, teamTabs } from "./teamTabs";

describe("teamTabs", () => {
	it("makes the team a tab on a phone only, and suggestions one on a wide pane only", () => {
		expect(teamTabs(true).map((t) => t.key)).toEqual(["team", "defence", "offence", "balance"]);
		expect(teamTabs(false).map((t) => t.key)).toEqual(["defence", "offence", "balance", "suggestions"]);
	});

	it("shows the picked tab where the width has it, else the first", () => {
		expect(shownTeamTab("offence", true)).toBe("offence");
		expect(shownTeamTab("offence", false)).toBe("offence");
		expect(shownTeamTab("team", false)).toBe("defence");
		expect(shownTeamTab("suggestions", true)).toBe("team");
	});
});
