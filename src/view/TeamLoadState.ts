import { findMove } from "../data/moveNames";
import type { EvolutionNode, MoveDetail, MoveEntry, PokedexTableRow } from "../data/types";
import { preEvolutions } from "../utils/evolutionStrip";

// Owns what the Team screen loads beside the browse rows: each move's
// details, each learnset (a member's and its pre-evolutions', CONTEXT.md
// "Pre-evolution move"), each member's scoped evolution chain, and the move
// picker's batch of details. It decides what is asked for, asks for each once
// while the screen is open, keeps what failed, and says what Retry and an
// opened picker ask for again. Presentation (the warnings row, Retry's count,
// Notices) is the caller's (see DetailLoadState and PokedexLoadState, the same
// pattern for the detail screen and browse).
//
// One instance per mounted Team screen, kept across a switch between teams, so
// moves and learnsets loaded for one are there for the next. Every map and set
// in the snapshot is replaced, never changed in place, when something lands:
// a Svelte caller holds the snapshot in $state.raw and reassigns it on each
// onUpdate (one per answer, as the screen's own maps once updated).
export interface TeamLoaders {
	// A member's evolution chain, scoped to its variety (the repository's
	// getScopedEvolutionChain); null on failure.
	loadEvolutionChain: (id: number) => Promise<EvolutionNode | null>;
	// A learnset by its row's id (the repository's getLearnset); null on failure.
	loadLearnset: (id: number) => Promise<MoveEntry[] | null>;
	// One move's details (the repository's getMoveDetails); rejects on failure.
	loadMoveDetail: (name: string) => Promise<MoveDetail>;
	// Many moves' details, each reported as it lands (the repository's
	// getMoveDetailsForMoves); a failure is skipped.
	loadMoveDetails: (names: string[], onResult: (name: string, detail: MoveDetail) => void) => Promise<void>;
}

// What the loads need of a roster member (RosterMember fits): nothing the
// analysis works out, since the analysis reads what these loads bring.
export interface TeamLoadMember {
	row: Pick<PokedexTableRow, "id"> | null;
	// As the note has them, in any spelling of a real move.
	moveNames: readonly string[];
}

export interface TeamLoadSnapshot {
	// By the move's matched PokeAPI name: null when its load failed (Retry asks
	// again), missing while it loads. A picker batch's failure stays missing.
	moveDetails: ReadonlyMap<string, MoveDetail | null>;
	// By pokemon id, once loaded. A failed one stays missing and is in
	// failedLearnsets: only an opened picker asks for it again, never Retry.
	learnsets: ReadonlyMap<number, MoveEntry[]>;
	failedLearnsets: ReadonlySet<number>;
	// By the member's row id: null while loading and when it failed, both
	// drawn as no strip. A Pokémon with no line still has a chain, so the
	// loader's null is always a failure.
	chains: ReadonlyMap<number, EvolutionNode | null>;
	// In the order they failed: the warnings row's "couldn't load" lines.
	failedChains: ReadonlySet<number>;
}

export interface TeamPicker {
	// The picked member's row id.
	rowId: number;
	// The team's game (a version group), whose moves the picker lists.
	game: string;
}

export class TeamLoadState {
	private moveDetails = new Map<string, MoveDetail | null>();
	private learnsets = new Map<number, MoveEntry[]>();
	private failedLearnsets = new Set<number>();
	private chains = new Map<number, EvolutionNode | null>();
	private failedChains = new Set<number>();
	// Asked for and not yet answered: a learnset once asked is not asked
	// again until an opened picker clears its failure.
	private readonly askedLearnsets = new Set<number>();
	// Moves the roster asked for, and moves a picker batch asked for. Kept
	// apart: each asks only past its own pending set.
	private readonly pendingMoves = new Set<string>();
	private readonly pickerPending = new Set<string>();
	private roster: readonly TeamLoadMember[] = [];
	private picker: TeamPicker | null = null;
	private cancelled = false;

	constructor(
		private readonly loaders: TeamLoaders,
		private readonly onUpdate: () => void = () => {},
	) {}

	snapshot(): TeamLoadSnapshot {
		return {
			moveDetails: this.moveDetails,
			learnsets: this.learnsets,
			failedLearnsets: this.failedLearnsets,
			chains: this.chains,
			failedChains: this.failedChains,
		};
	}

	// The screen unmounted: answers still in flight are dropped.
	cancel(): void {
		this.cancelled = true;
	}

	// The open team's members (teamRoster). Asks for:
	// - every move's details by its matched name, except an unknown move (never
	//   asked for, so it never fails or joins Retry);
	// - the learnsets of each member with moves, and its pre-evolutions' once
	//   its line has loaded;
	// - each member's evolution chain.
	setRoster(roster: readonly TeamLoadMember[]): void {
		this.roster = roster;
		this.askForRoster();
		for (const member of roster) {
			if (member.row && !this.chains.has(member.row.id)) this.requestChain(member.row.id);
		}
	}

	// The move picker opened on a member: a learnset of its line that failed
	// before is asked for again.
	openPicker(rowId: number): void {
		for (const id of [rowId, ...this.preEvolutionIds(rowId)]) {
			if (this.failedLearnsets.has(id)) this.askedLearnsets.delete(id);
			this.requestLearnset(id);
		}
	}

	// The member and game the open move picker lists, or null when none is
	// open. Every move it lists has its details asked for once, in a batch: the
	// type column, the type filter and the Info popovers read them.
	setPicker(picker: TeamPicker | null): void {
		this.picker = picker;
		this.askForPicker();
	}

	// Retry: asks again for every failed move and every failed line of a
	// member on the roster. A failed learnset is left to an opened picker.
	retry(): void {
		const wanted = new Set(this.wantedMoves());
		const failedMoves = [...this.moveDetails].flatMap(([name, detail]) => (detail === null && wanted.has(name) ? [name] : []));
		if (failedMoves.length > 0) {
			this.moveDetails = new Map(this.moveDetails);
			for (const name of failedMoves) this.moveDetails.delete(name);
		}
		for (const name of failedMoves) this.requestMove(name);
		const onRoster = new Set(this.roster.flatMap((m) => (m.row ? [m.row.id] : [])));
		for (const id of [...this.failedChains]) {
			if (onRoster.has(id)) this.requestChain(id);
		}
	}

	private wantedMoves(): string[] {
		return this.roster.flatMap((m) => m.moveNames.flatMap((name) => findMove(name)?.name ?? []));
	}

	private preEvolutionIds(rowId: number): number[] {
		return (linePreEvolutions(this.chains, rowId) ?? []).map((stage) => stage.id);
	}

	private askForRoster(): void {
		for (const name of this.wantedMoves()) {
			if (this.moveDetails.has(name) || this.pendingMoves.has(name)) continue;
			this.requestMove(name);
		}
		for (const m of this.roster) {
			if (!m.row || m.moveNames.length === 0) continue;
			for (const id of [m.row.id, ...this.preEvolutionIds(m.row.id)]) this.requestLearnset(id);
		}
	}

	private askForPicker(): void {
		const picker = this.picker;
		if (!picker) return;
		const { learnset, preEvolutions } = pickerLearnsets(this.snapshot(), picker.rowId);
		if (!learnset) return;
		const lists = [learnset, ...preEvolutions.map((pre) => pre.learnset)];
		const names = [...new Set(lists.flat().filter((m) => m.versionGroup === picker.game).map((m) => m.name))];
		const wanted = names.filter((name) => !this.moveDetails.has(name) && !this.pickerPending.has(name));
		if (wanted.length === 0) return;
		for (const name of wanted) this.pickerPending.add(name);
		void this.loaders
			.loadMoveDetails(wanted, (name, detail) => this.setMove(name, detail))
			.finally(() => {
				for (const name of wanted) this.pickerPending.delete(name);
			});
	}

	private requestMove(name: string): void {
		this.pendingMoves.add(name);
		void this.loaders
			.loadMoveDetail(name)
			.then(
				(detail) => this.setMove(name, detail),
				() => this.setMove(name, null),
			)
			.finally(() => this.pendingMoves.delete(name));
	}

	private setMove(name: string, detail: MoveDetail | null): void {
		if (this.cancelled) return;
		this.moveDetails = new Map(this.moveDetails).set(name, detail);
		this.onUpdate();
	}

	private requestLearnset(id: number): void {
		if (this.askedLearnsets.has(id)) return;
		this.askedLearnsets.add(id);
		if (this.failedLearnsets.has(id)) {
			this.failedLearnsets = new Set(this.failedLearnsets);
			this.failedLearnsets.delete(id);
			this.onUpdate();
		}
		void this.loaders.loadLearnset(id).then((learnset) => {
			if (this.cancelled) return;
			if (learnset) this.learnsets = new Map(this.learnsets).set(id, learnset);
			else this.failedLearnsets = new Set(this.failedLearnsets).add(id);
			this.onUpdate();
			// A landed learnset can fill the open picker's list.
			this.askForPicker();
		});
	}

	private requestChain(id: number): void {
		if (this.failedChains.has(id)) {
			this.failedChains = new Set(this.failedChains);
			this.failedChains.delete(id);
		}
		this.chains = new Map(this.chains).set(id, null);
		this.onUpdate();
		void this.loaders.loadEvolutionChain(id).then((chain) => {
			if (this.cancelled) return;
			this.chains = new Map(this.chains).set(id, chain);
			if (chain === null) this.failedChains = new Set(this.failedChains).add(id);
			this.onUpdate();
			// A landed line names its pre-evolutions, whose learnsets are next.
			if (chain !== null) {
				this.askForRoster();
				this.askForPicker();
			}
		});
	}
}

// A member's pre-evolutions, first stage first, from its line; null until the
// line loads (or when it failed).
export function linePreEvolutions(
	chains: TeamLoadSnapshot["chains"],
	rowId: number,
): Pick<EvolutionNode, "id" | "name" | "formLabel">[] | null {
	const chain = chains.get(rowId);
	return chain ? (preEvolutions(chain, rowId) ?? []) : null;
}

// What the analysis judges legality by: a member's learnset only once its
// pre-evolutions' have loaded too, so nothing is flagged that one of them
// learns. Keyed by the member's PokeAPI name.
export function lineLearnsets(
	rows: readonly (Pick<PokedexTableRow, "id" | "pokemonName"> | null)[],
	snapshot: TeamLoadSnapshot,
): { own: Map<string, MoveEntry[]>; earlier: Map<string, MoveEntry[][]> } {
	const lines = rows.flatMap((row) => {
		const learnset = row && snapshot.learnsets.get(row.id);
		const pre = row && linePreEvolutions(snapshot.chains, row.id)?.map((stage) => snapshot.learnsets.get(stage.id));
		if (!row || !learnset || !pre) return [];
		const earlier = pre.filter((l): l is MoveEntry[] => l !== undefined);
		return earlier.length === pre.length ? [{ name: row.pokemonName, learnset, earlier }] : [];
	});
	return {
		own: new Map(lines.map((line) => [line.name, line.learnset])),
		earlier: new Map(lines.map((line) => [line.name, line.earlier])),
	};
}

// The move picker's lists for a member: its own learnset (undefined while it
// loads, null when it failed) and each pre-evolution's that has loaded, first
// stage first (the "As Staryu" sections; one that failed is left out).
export function pickerLearnsets(
	snapshot: TeamLoadSnapshot,
	rowId: number,
): {
	learnset: MoveEntry[] | null | undefined;
	preEvolutions: (Pick<EvolutionNode, "id" | "name" | "formLabel"> & { learnset: MoveEntry[] })[];
} {
	const learnset = snapshot.learnsets.get(rowId) ?? (snapshot.failedLearnsets.has(rowId) ? null : undefined);
	const preEvolutions = (linePreEvolutions(snapshot.chains, rowId) ?? []).flatMap((stage) => {
		const stageLearnset = snapshot.learnsets.get(stage.id);
		return stageLearnset ? [{ ...stage, learnset: stageLearnset }] : [];
	});
	return { learnset, preEvolutions };
}
