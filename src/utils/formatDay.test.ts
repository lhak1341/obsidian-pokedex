import { describe, expect, it } from "vitest";
import { formatDay } from "./formatDay";

describe("formatDay", () => {
	it("writes an ISO day as day, short month and year", () => {
		expect(formatDay("2026-12-13")).toBe("13 Dec 2026");
	});

	it("drops a leading zero, and names the first and last month", () => {
		expect(formatDay("2027-01-05")).toBe("5 Jan 2027");
		expect(formatDay("2027-12-31")).toBe("31 Dec 2027");
	});
});
