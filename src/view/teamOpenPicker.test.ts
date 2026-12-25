import { describe, expect, it } from "vitest";
import { makeRow } from "../data/__fixtures__/rows";
import { isSheet, openPickerMember, type OpenPicker, type PickerMember } from "./teamOpenPicker";

const PATH = "Teams/Kanto.md";
const ROW = makeRow();

function member(name: string, moveNames: string[] = []): PickerMember {
	return { name, moveNames, row: ROW };
}

const roster = [member("pikachu", ["thunderbolt", "surf"]), member("starmie", ["surf", "psychic", "recover", "ice-beam"])];

const ability: OpenPicker = { kind: "ability", path: PATH, slot: 0, name: "pikachu" };
const item: OpenPicker = { kind: "item", path: PATH, slot: 0, name: "pikachu" };
const addMove: OpenPicker = { kind: "move", path: PATH, slot: 0, name: "pikachu", replacing: null };

describe("openPickerMember", () => {
	it("is undefined with no picker open", () => {
		expect(openPickerMember(null, PATH, roster)).toBeUndefined();
	});

	// Every kind closes when its member leaves its slot or another team opens.
	describe.each([ability, item, addMove])("a $kind picker", (open) => {
		it("stays open while its member holds its slot", () => {
			expect(openPickerMember(open, PATH, roster)).toBe(roster[0]);
		});
		it("closes when another team is open", () => {
			expect(openPickerMember(open, "Teams/Johto.md", roster)).toBeUndefined();
		});
		it("closes when no team is open", () => {
			expect(openPickerMember(open, undefined, roster)).toBeUndefined();
		});
		it("closes when its slot is gone", () => {
			expect(openPickerMember(open, PATH, [])).toBeUndefined();
		});
		it("closes when another member took its slot", () => {
			expect(openPickerMember(open, PATH, [member("raichu"), roster[1]])).toBeUndefined();
		});
	});

	it("keeps an add open with three moves and closes it on the fourth", () => {
		const three = [member("pikachu", ["thunderbolt", "surf", "quick-attack"])];
		const four = [member("pikachu", ["thunderbolt", "surf", "quick-attack", "thunder-wave"])];
		expect(openPickerMember(addMove, PATH, three)).toBe(three[0]);
		expect(openPickerMember(addMove, PATH, four)).toBeUndefined();
	});

	it("keeps a replace open while the replaced move is there, at four moves too", () => {
		const replace: OpenPicker = { kind: "move", path: PATH, slot: 1, name: "starmie", replacing: "psychic" };
		expect(openPickerMember(replace, PATH, roster)).toBe(roster[1]);
	});

	it("closes a replace once the replaced move is gone", () => {
		const replace: OpenPicker = { kind: "move", path: PATH, slot: 0, name: "pikachu", replacing: "surf" };
		expect(openPickerMember(replace, PATH, [member("pikachu", ["thunderbolt", "hydro-pump"])])).toBeUndefined();
	});

	it("closes a move picker once its member can't be shown (its generation turned off), and only that one", () => {
		const off = [{ ...roster[0], row: null }];
		const replace: OpenPicker = { kind: "move", path: PATH, slot: 0, name: "pikachu", replacing: "surf" };
		expect([addMove, replace].map((open) => openPickerMember(open, PATH, off))).toEqual([undefined, undefined]);
		expect([ability, item].map((open) => openPickerMember(open, PATH, off))).toEqual([off[0], off[0]]);
	});

	it("never closes an item or ability picker for a full move set", () => {
		const full = [roster[1]];
		expect(openPickerMember({ ...item, name: "starmie" }, PATH, full)).toBe(full[0]);
		expect(openPickerMember({ ...ability, name: "starmie" }, PATH, full)).toBe(full[0]);
	});
});

describe("isSheet", () => {
	it.each([
		[null, false],
		[ability, false],
		[item, true],
		[addMove, true],
	] as const)("%o is a sheet: %s", (open, sheet) => {
		expect(isSheet(open)).toBe(sheet);
	});
});
