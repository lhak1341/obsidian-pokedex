import { describe, expect, it } from "vitest";
import { abilityName } from "../data/abilityNames";
import { makeRow } from "../data/__fixtures__/rows";
import { moveName } from "../data/moveNames";
import type { MemberItem, MemberMove, TeamMemberState, TeamView } from "./teamAnalysis";
import { warningsRow, type WarningsRowInput } from "./teamWarningsRow";

const THUNDERBOLT = moveName("thunderbolt")!;
const STATIC = abilityName("static")!;

function member(slot: number, name: string, id: number, extra: Partial<TeamMemberState> = {}): TeamMemberState {
	return {
		slot, name, moveNames: [], abilityName: null, itemName: null,
		row: makeRow({ id, name, pokemonName: name }), types: null, stats: null, abilities: null,
		moves: [], ability: null, abilityOptions: [], item: null,
		offenceUncounted: false, uncounted: null, suggestion: null, memberGeneration: 1,
		...extra,
	};
}

function move(label: string, extra: Partial<MemberMove> = {}): MemberMove {
	return { name: label.toLowerCase(), known: null, key: label.toLowerCase(), label, status: "loaded", suggestion: null, shown: null, illegal: false, ...extra };
}

type View = NonNullable<WarningsRowInput["view"]>;
function view(members: TeamMemberState[], extra: Partial<Pick<TeamView, "warnings" | "failedMoves" | "unknownMoves" | "unknownAbilities">> = {}): View {
	return { members, warnings: [], failedMoves: [], unknownMoves: [], unknownAbilities: [], ...extra };
}

function row(v: View | null, extra: Partial<WarningsRowInput> = {}) {
	return warningsRow({ note: { warnings: [], generation: 4 }, view: v, failedChainIds: [], loading: false, gameLabel: "Diamond/Pearl", ...extra });
}

const texts = (v: View | null, extra: Partial<WarningsRowInput> = {}) => row(v, extra).lines.map((l) => l.text);

describe("warningsRow", () => {
	it("orders the note's warnings, counts, each kind's unknown before its can't-have lines, then couldn't-load lines", () => {
		const pikachu = member(0, "pikachu", 25, {
			moves: [move("Surf", { illegal: true })],
			ability: { name: "drizzle", known: null, key: "drizzle", label: "Drizzle", written: true, illegal: true, unknown: false, suggestion: null },
			item: { name: "covert-cloak", known: { name: "covert-cloak", generation: 8, label: "Covert Cloak", category: "", effect: "" }, illegal: "later-generation" },
		});
		const raichu = member(1, "raichu", 26);
		const v = view([pikachu, raichu], {
			warnings: ["1 of 2 members counted"],
			unknownMoves: [{ slot: 1, move: "thunderbolx", label: "Thunderbolx", suggestion: null }],
			unknownAbilities: [{ slot: 1, ability: "statik", label: "Statik", suggestion: null }],
			failedMoves: [{ slot: 1, move: "thunder", label: "Thunder" }],
		});
		expect(texts(v, { note: { warnings: [{ kind: "over-size", count: 7 }], generation: 4 }, failedChainIds: [26] })).toEqual([
			"7 of 6 members",
			"1 of 2 members counted",
			"Raichu's move Thunderbolx isn't a move",
			"Pikachu can't learn Surf in Diamond/Pearl",
			"Raichu's ability Statik isn't an ability",
			"Pikachu can't have Drizzle in Gen 4",
			"Pikachu can't hold Covert Cloak in Gen 4: it's from Gen 8",
			"Thunder (Raichu) not counted: couldn't load",
			"Raichu's evolution line couldn't load",
		]);
	});

	it("words each line", () => {
		const noRow = { ...member(0, "pikachuu", 0), row: null };
		const unknownItem: MemberItem = { name: "kings-rok", known: null, illegal: "unknown" };
		const cases: [View, string[]][] = [
			[view([{ ...member(0, "pikachu", 25), item: unknownItem }]), ["Pikachu's item Kings Rok isn't a held item"]],
			[view([noRow], { unknownMoves: [{ slot: 0, move: "x", label: "X", suggestion: null }] }), ["pikachuu's move X isn't a move"]],
			[view([member(0, "pikachu", 25)], { failedMoves: [{ slot: 3, move: "thunder", label: "Thunder" }] }), ["Thunder (Thunder) not counted: couldn't load"]],
		];
		for (const [v, expected] of cases) expect(texts(v)).toEqual(expected);
	});

	it("carries a Did you mean fix only where one is close", () => {
		const pikachu = member(0, "pikachu", 25);
		const v = view([pikachu], {
			unknownMoves: [
				{ slot: 0, move: "thunderbolx", label: "Thunderbolx", suggestion: THUNDERBOLT },
				{ slot: 0, move: "zzzzzz", label: "Zzzzzz", suggestion: null },
			],
			unknownAbilities: [{ slot: 0, ability: "statik", label: "Statik", suggestion: STATIC }],
		});
		const [moveLine, plain, abilityLine] = row(v).lines;
		expect(moveLine.fix).toEqual({ kind: "move", member: pikachu, move: "thunderbolx", label: "Thunderbolx", suggestion: THUNDERBOLT });
		expect(plain.fix).toBe(null);
		expect(abilityLine.fix).toEqual({ kind: "ability", member: pikachu, suggestion: STATIC });
	});

	it("drops a line whose slot or line has no member on the roster", () => {
		const v = view([member(0, "pikachu", 25)], { unknownMoves: [{ slot: 4, move: "x", label: "X", suggestion: null }] });
		expect(row(v, { failedChainIds: [99] })).toEqual({ lines: [], retryCount: 0, retriesBrowse: false });
	});

	it("counts for Retry each member not loaded, each failed move once, and each failed line", () => {
		const notLoaded = { ...member(2, "eevee", 0), row: null, uncounted: "not-loaded" as const };
		const v = view([member(0, "pikachu", 25), member(1, "raichu", 26), notLoaded], {
			failedMoves: [
				{ slot: 0, move: "thunder", label: "Thunder" },
				{ slot: 1, move: "thunder", label: "Thunder" },
			],
		});
		const result = row(v, { failedChainIds: [25] });
		// Two move lines and one line for the chain; the member has no line.
		expect(result.lines.length).toBe(3);
		expect(result.retryCount).toBe(3);
		expect(result.retriesBrowse).toBe(true);
	});

	it("counts no member as failed while the browse load streams", () => {
		const notLoaded = { ...member(0, "eevee", 0), row: null, uncounted: "not-loaded" as const };
		expect(row(view([notLoaded]), { loading: true })).toEqual({ lines: [], retryCount: 0, retriesBrowse: false });
	});

	it("is empty with no team open", () => {
		expect(row(null)).toEqual({ lines: [], retryCount: 0, retriesBrowse: false });
	});
});
