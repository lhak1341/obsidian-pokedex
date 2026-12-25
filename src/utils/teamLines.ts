import type { EvolutionNode, MoveEntry } from "../data/types";
import { preEvolutions } from "./evolutionStrip";

// What a Team's members learn and evolve from: each one's evolution chain, its
// own learnset and its pre-evolutions' (CONTEXT.md "Pre-evolution move").

// The repository's reads, by a row's id.
export interface LineSource {
	getEvolutionChain: (id: number) => EvolutionNode | null;
	getLearnset: (id: number) => MoveEntry[] | null;
}

export type LineStage = Pick<EvolutionNode, "id" | "name" | "formLabel"> & { learnset: readonly MoveEntry[] };

// One per mounted Team screen. It keeps what it read: a learnset is parsed on
// every ask, and the analysis asks for each member's whole line on every change
// to the team.
export class TeamLines {
	private readonly chains = new Map<number, EvolutionNode>();
	private readonly learnsets = new Map<number, readonly MoveEntry[]>();

	constructor(private readonly source: LineSource) {}

	// Scoped to the member's own variety, as the source gives it.
	chain(id: number): EvolutionNode {
		return keep(this.chains, id, () => this.source.getEvolutionChain(id));
	}

	learnset(id: number): readonly MoveEntry[] {
		return keep(this.learnsets, id, () => this.source.getLearnset(id));
	}

	// First stage first; none for a first stage, or for a Pokémon its own chain
	// doesn't name (Manaphy).
	preEvolutions(id: number): LineStage[] {
		return (preEvolutions(this.chain(id), id) ?? []).map((stage) => ({ ...stage, learnset: this.learnset(stage.id) }));
	}

	// Whether it can know the move in the game: it learns it there, or an
	// earlier stage does.
	canLearn(id: number, move: string, game: string): boolean {
		return [this.learnset(id), ...this.preEvolutions(id).map((stage) => stage.learnset)].some((learnset) =>
			learnset.some((m) => m.name === move && m.versionGroup === game),
		);
	}
}

function keep<T>(kept: Map<number, T>, id: number, read: () => T | null): T {
	const held = kept.get(id);
	if (held !== undefined) return held;
	const value = read();
	// Every row and Chain member has both (committed-pack.test.ts).
	if (value === null) throw new Error(`The Data pack has no learnset or chain for ${id}`);
	kept.set(id, value);
	return value;
}
