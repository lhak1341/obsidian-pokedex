import { describe, expect, it } from "vitest";
import { formatBytes } from "./formatBytes";

describe("formatBytes", () => {
	it("formats under 1024 bytes as B", () => {
		expect(formatBytes(0)).toBe("0 B");
		expect(formatBytes(500)).toBe("500 B");
	});

	it("formats 1024 and above as whole KB, below 1024 KB", () => {
		expect(formatBytes(1024)).toBe("1 KB");
		expect(formatBytes(1700)).toBe("2 KB");
	});

	it("formats 1024*1024 and above as whole MB", () => {
		expect(formatBytes(1024 * 1024)).toBe("1 MB");
		expect(formatBytes(88_500_000)).toBe("84 MB");
	});
});
