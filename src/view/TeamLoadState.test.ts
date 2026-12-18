import { describe, expect, it } from "vitest";
import type { EvolutionNode, MoveDetail, MoveEntry } from "../data/types";
import type { MemberMove } from "../utils/teamAnalysis";
import { lineLearnsets, pickerLearnsets, TeamLoadState, type TeamLoadMember } from "./TeamLoadState";

// Each loader call waits until the test answers it, so a test says what
// lands, and in which order.
class Calls<K, T> {
	readonly asked: K[] = [];
	private readonly waiting: { key: K; resolve: (value: T) => void; reject: (error: Error) => void }[] = [];
	readonly load = (key: K): Promise<T> =>
		new Promise<T>((resolve, reject) => {
			this.asked.push(key);
			this.waiting.push({ key, resolve, reject });
		});
	answer(key: K, value: T): void {
		this.take(key).resolve(value);
	}
	fail(key: K): void {
		this.take(key).reject(new Error("offline"));
	}
	private take(key: K) {
		const i = this.waiting.findIndex((w) => w.key === key);
		if (i < 0) throw new Error(`nothing waits for ${String(key)}`);
		return this.waiting.splice(i, 1)[0];
	}
}

interface Batch {
	names: string[];
	onResult: (name: string, detail: MoveDetail) => void;
	done: () => void;
}

function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

function node(id: number, children: EvolutionNode[] = []): EvolutionNode {
	return {
		id, dexNumber: id, formLabel: null, name: `p${id}`, minLevel: null, trigger: null, item: null, minHappiness: null, timeOfDay: null,
		heldItem: null, minBeauty: null, relativePhysicalStats: null, location: null, knownMove: null, partySpecies: null, gender: null,
		tradeSpecies: null, needsOverworldRain: false, turnUpsideDown: false, region: null, minDamageTaken: null, usedMove: null,
		minMoveCount: null, minSteps: null, knownMoveType: null, minAffection: null, partyType: null, needsMultiplayer: false,
		allowedNatures: [], chancePercent: null, children,
	};
}

// Pichu (172) -> Pikachu (25) -> Raichu (26); Ditto (132) has no line.
const PIKACHU_LINE = node(172, [node(25, [node(26)])]);
const DITTO_LINE = node(132);

const detail = (type: string): MoveDetail => ({ type, category: "special", power: 90, accuracy: 100, pp: 15, pastValues: [], description: null });
const entry = (name: string, versionGroup = "emerald"): MoveEntry => ({ name, levelLearnedAt: 1, learnMethod: "level-up", versionGroup });

function member(id: number, moves: [key: string, status?: MemberMove["status"]][] = []): TeamLoadMember {
	return {
		row: { id },
		moveNames: moves.map(([key]) => key),
		moves: moves.map(([key, status = "loading"]) => ({ key, status })),
	};
}

function setup() {
	const chains = new Calls<number, EvolutionNode | null>();
	const learnsets = new Calls<number, MoveEntry[] | null>();
	const moves = new Calls<string, MoveDetail>();
	const batches: Batch[] = [];
	let updates = 0;
	const loads = new TeamLoadState(
		{
			loadEvolutionChain: chains.load,
			loadLearnset: learnsets.load,
			loadMoveDetail: moves.load,
			loadMoveDetails: (names, onResult) =>
				new Promise<void>((done) => {
					batches.push({ names, onResult, done });
				}),
		},
		() => updates++,
	);
	return { loads, chains, learnsets, moves, batches, updates: () => updates };
}

describe("TeamLoadState: moves", () => {
	it("asks for each known move once, by its key, and never for an unknown one", async () => {
		const { loads, moves } = setup();
		const roster = [member(25, [["thunderbolt"], ["thunder-bolt-typo", "unknown"]]), member(26, [["thunderbolt"]])];
		loads.setRoster(roster);
		loads.setRoster(roster);
		expect(moves.asked).toEqual(["thunderbolt"]);

		moves.answer("thunderbolt", detail("electric"));
		await settle();
		loads.setRoster(roster);
		expect(moves.asked).toEqual(["thunderbolt"]);
		expect(loads.snapshot().moveDetails.get("thunderbolt")?.type).toBe("electric");
	});

	it("keeps a failed move as null, and Retry asks again only for a failed move still on the roster", async () => {
		const { loads, moves } = setup();
		loads.setRoster([member(25, [["thunderbolt"], ["surf"]]), member(26, [["tackle"]])]);
		moves.fail("thunderbolt");
		moves.fail("tackle");
		moves.answer("surf", detail("water"));
		await settle();
		expect(loads.snapshot().moveDetails.get("thunderbolt")).toBeNull();

		loads.setRoster([member(25, [["thunderbolt"], ["surf"]])]);
		loads.retry();
		expect(moves.asked).toEqual(["thunderbolt", "surf", "tackle", "thunderbolt"]);
		// Asked again: loading, so no longer failed.
		expect(loads.snapshot().moveDetails.has("thunderbolt")).toBe(false);
		expect(loads.snapshot().moveDetails.get("tackle")).toBeNull();
	});
});

describe("TeamLoadState: learnsets", () => {
	it("asks for a member's learnset only when it has moves, and its pre-evolutions' once its line lands", async () => {
		const { loads, chains, learnsets } = setup();
		loads.setRoster([member(26, [["thunderbolt"]]), member(132)]);
		expect(learnsets.asked).toEqual([26]);
		expect(chains.asked).toEqual([26, 132]);

		chains.answer(26, PIKACHU_LINE);
		await settle();
		expect(learnsets.asked).toEqual([26, 172, 25]);
	});

	it("keeps a failed learnset failed through Retry; an opened picker asks again for the line's failed ones only", async () => {
		const { loads, chains, learnsets } = setup();
		loads.setRoster([member(26, [["thunderbolt"]])]);
		chains.answer(26, PIKACHU_LINE);
		await settle();
		learnsets.answer(26, [entry("thunderbolt")]);
		learnsets.answer(172, null);
		learnsets.answer(25, [entry("surf")]);
		await settle();
		expect([...loads.snapshot().failedLearnsets]).toEqual([172]);

		loads.retry();
		loads.setRoster([member(26, [["thunderbolt"]])]);
		expect(learnsets.asked).toEqual([26, 172, 25]);

		loads.openPicker(26);
		expect(learnsets.asked).toEqual([26, 172, 25, 172]);
		expect(loads.snapshot().failedLearnsets.size).toBe(0);
	});

	it("counts a member's learnset for the analysis only once every pre-evolution's has loaded", async () => {
		const { loads, chains, learnsets } = setup();
		const rows = [{ id: 26, pokemonName: "raichu" }, null];
		loads.setRoster([member(26, [["thunderbolt"]])]);
		learnsets.answer(26, [entry("thunderbolt")]);
		await settle();
		// No line yet: its pre-evolutions aren't known.
		expect(lineLearnsets(rows, loads.snapshot()).own.size).toBe(0);

		chains.answer(26, PIKACHU_LINE);
		await settle();
		learnsets.answer(172, [entry("charm")]);
		await settle();
		expect(lineLearnsets(rows, loads.snapshot()).own.size).toBe(0);

		learnsets.answer(25, [entry("surf")]);
		await settle();
		const lines = lineLearnsets(rows, loads.snapshot());
		expect(lines.own.get("raichu")?.map((m) => m.name)).toEqual(["thunderbolt"]);
		expect(lines.earlier.get("raichu")?.map((l) => l.map((m) => m.name))).toEqual([["charm"], ["surf"]]);
	});
});

describe("TeamLoadState: evolution lines", () => {
	it("asks for each member's line once; null while loading, and a null answer is a failed line", async () => {
		const { loads, chains } = setup();
		loads.setRoster([member(26), member(132)]);
		loads.setRoster([member(26), member(132)]);
		expect(chains.asked).toEqual([26, 132]);
		expect(loads.snapshot().chains.get(26)).toBeNull();
		expect(loads.snapshot().failedChains.size).toBe(0);

		chains.answer(26, null);
		chains.answer(132, DITTO_LINE);
		await settle();
		expect([...loads.snapshot().failedChains]).toEqual([26]);
		expect(loads.snapshot().chains.get(132)).toBe(DITTO_LINE);
	});

	it("Retry asks again for a failed line still on the roster, and clears it when it lands", async () => {
		const { loads, chains } = setup();
		loads.setRoster([member(26), member(132)]);
		chains.answer(26, null);
		chains.answer(132, null);
		await settle();

		loads.setRoster([member(26)]);
		loads.retry();
		expect(chains.asked).toEqual([26, 132, 26]);
		expect([...loads.snapshot().failedChains]).toEqual([132]);

		chains.answer(26, PIKACHU_LINE);
		await settle();
		expect(loads.snapshot().chains.get(26)).toBe(PIKACHU_LINE);
		expect([...loads.snapshot().failedChains]).toEqual([132]);
	});
});

describe("TeamLoadState: the move picker", () => {
	async function withLine() {
		const s = setup();
		s.loads.setRoster([member(26, [["thunderbolt"]])]);
		s.chains.answer(26, PIKACHU_LINE);
		await settle();
		return s;
	}

	it("reads its learnset as undefined while loading, null when failed, and only the pre-evolutions that loaded", async () => {
		const { loads, learnsets } = await withLine();
		expect(pickerLearnsets(loads.snapshot(), 26).learnset).toBeUndefined();
		learnsets.answer(26, null);
		learnsets.answer(172, null);
		learnsets.answer(25, [entry("surf")]);
		await settle();
		const lists = pickerLearnsets(loads.snapshot(), 26);
		expect(lists.learnset).toBeNull();
		expect(lists.preEvolutions.map((stage) => [stage.id, stage.name])).toEqual([[25, "p25"]]);
	});

	it("asks in one batch for the game's moves its lists name that aren't loaded or asked for", async () => {
		const { loads, learnsets, moves, batches } = await withLine();
		moves.answer("thunderbolt", detail("electric"));
		learnsets.answer(26, [entry("thunderbolt"), entry("thunder"), entry("thunder", "platinum")]);
		learnsets.answer(172, [entry("charm")]);
		await settle();
		loads.setPicker({ rowId: 26, game: "emerald" });
		expect(batches.map((b) => b.names)).toEqual([["thunder", "charm"]]);

		// A pre-evolution's learnset landing widens the list: only its new move.
		learnsets.answer(25, [entry("surf"), entry("thunder")]);
		await settle();
		expect(batches.map((b) => b.names)).toEqual([["thunder", "charm"], ["surf"]]);
	});

	it("leaves a batch failure missing, and asks for it again when the picker next shows", async () => {
		const { loads, learnsets, batches } = await withLine();
		learnsets.answer(26, [entry("thunder"), entry("charm")]);
		learnsets.answer(172, []);
		learnsets.answer(25, []);
		await settle();
		loads.setPicker({ rowId: 26, game: "emerald" });
		const first = batches[0];
		first.onResult("thunder", detail("electric"));
		first.done();
		await settle();
		expect(loads.snapshot().moveDetails.get("thunder")?.type).toBe("electric");
		expect(loads.snapshot().moveDetails.has("charm")).toBe(false);

		loads.setPicker(null);
		loads.setPicker({ rowId: 26, game: "emerald" });
		expect(batches.map((b) => b.names)).toEqual([["thunder", "charm"], ["charm"]]);
	});
});

describe("TeamLoadState: updates", () => {
	it("hands a new map on every answer, and nothing after cancel()", async () => {
		const { loads, moves, updates } = setup();
		loads.setRoster([member(25, [["thunderbolt"], ["surf"]])]);
		const before = loads.snapshot().moveDetails;
		moves.answer("thunderbolt", detail("electric"));
		await settle();
		const after = loads.snapshot().moveDetails;
		expect(after).not.toBe(before);
		expect(before.has("thunderbolt")).toBe(false);

		const counted = updates();
		loads.cancel();
		moves.answer("surf", detail("water"));
		await settle();
		expect(updates()).toBe(counted);
		expect(loads.snapshot().moveDetails.has("surf")).toBe(false);
	});
});
