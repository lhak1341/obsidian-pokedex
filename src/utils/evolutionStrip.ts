import type { EvolutionNode, PokedexTableRow } from "../data/types";
import { matchesGenerations } from "./filterPokemon";
import { pokemonNameText } from "./pokemonDisplay";

// The evolution-line strip on a Team member's roster card (CONTEXT.md "Team
// member"): the stages to draw, the member's own ringed, and the branches a
// "+N" chip opens. Tapping a stage rewrites that member's slot in place
// (teamNote's replaceTeamMember), so a stage carries the PokeAPI name it
// writes. DOM-free: the chain is the repository's getEvolutionChain, already
// scoped to the member's own variety, so a regional form follows its own
// line (Alolan Rattata to Alolan Raticate).

export interface StripStage {
	// The PokeAPI pokemon id, which finds its sprite (Sprite.svelte).
	id: number;
	// Its PokeAPI name, the one spelling a slot is rewritten to.
	pokemonName: string;
	// Its name and form label, as a browse row has them, for
	// formatPokemonDisplayName / pokemonNameText.
	name: string;
	formLabel: string | null;
	// The member itself.
	current: boolean;
	// Its own generation when that is turned off: drawn, but it can't be chosen.
	offGeneration: number | null;
	// Introduced after the team's generation: marked "not in Gen N", still
	// choosable. False when the team has no generation or the stage's is off.
	laterGeneration: boolean;
}

// The stage's name as text no CSS capitalizes (its title, a "+N" menu item),
// and why it is dashed or can't be chosen.
export function stageTitle(stage: StripStage, generation: number | null): string {
	const name = pokemonNameText(stage);
	if (stage.laterGeneration) return `${name} · not in Gen ${generation ?? ""}`;
	return stage.offGeneration === null ? name : `${name} · Gen ${stage.offGeneration} is off`;
}

// The line under a strip that says why some of its stages look different (a
// title has no hover on a phone): `drawn` is what the strip shows, "+N" left
// out, since its menu says so itself. `markLater` is false for a member whose
// own card already says it isn't in the team's generation. null with nothing to
// say.
export function stripNote(drawn: readonly StripStage[], generation: number | null, markLater: boolean): string | null {
	const notes: string[] = [];
	if (markLater && drawn.some((stage) => stage.laterGeneration)) notes.push(`Dashed: not in Gen ${generation ?? ""}`);
	const off = [...new Set(drawn.flatMap((stage) => stage.offGeneration ?? []))].sort((a, b) => a - b);
	if (off.length > 0) {
		const last = off[off.length - 1];
		notes.push(`Can't be chosen: ${off.length === 1 ? `Gen ${last} is` : `Gens ${off.slice(0, -1).join(", ")} and ${last} are`} off`);
	}
	return notes.length > 0 ? notes.join(" · ") : null;
}

export interface EvolutionStrip {
	// The stages in line order: the member's pre-evolutions, the member, and
	// the stages after it up to where the line branches. A line that never
	// branches is drawn whole.
	stages: StripStage[];
	// Every other stage of the line, in the chain's order: what "+N" opens.
	// Empty for a line with no branch.
	branches: StripStage[];
}

// null when the member has no line (Rotom's forms, Tauros) or isn't in the
// chain it was given. `allRows` is every row of the Data pack, whatever
// generations are on: a stage it lacks is a form that can't be a member
// (three-segment Dudunsparce) and is left out, while one whose generation is off is
// drawn and says so.
export function evolutionStrip(
	chain: EvolutionNode,
	memberId: number,
	allRows: ReadonlyMap<number, PokedexTableRow>,
	enabledGenerations: readonly number[],
	teamGeneration: number | null,
): EvolutionStrip | null {
	const line = withRows(chain, allRows);
	if (line.children.length === 0) return null;
	const path = pathTo(line, memberId);
	if (path === null) return null;

	// Past the member, the line continues in the strip while it is a single path.
	let tail = path[path.length - 1];
	while (tail.children.length === 1) {
		tail = tail.children[0];
		path.push(tail);
	}
	const shown = new Set(path);
	const stage = ({ id }: EvolutionNode): StripStage[] => {
		const row = allRows.get(id);
		if (!row) return [];
		const on = matchesGenerations(row, [...enabledGenerations]);
		return [{
			id,
			pokemonName: row.pokemonName,
			name: row.name,
			formLabel: row.formLabel,
			current: id === memberId,
			offGeneration: on ? null : row.generationId,
			laterGeneration: on && teamGeneration !== null && row.generationId > teamGeneration,
		}];
	};
	return {
		stages: path.flatMap(stage),
		branches: allNodes(line).filter((node) => !shown.has(node)).flatMap(stage),
	};
}

// The chain without its forms that have no row. Each is the last of its line
// (evolutionStrip.test.ts walks every row's), so nothing after one is lost.
function withRows(node: EvolutionNode, allRows: ReadonlyMap<number, PokedexTableRow>): EvolutionNode {
	return { ...node, children: node.children.filter((child) => allRows.has(child.id)).map((child) => withRows(child, allRows)) };
}

// A member's pre-evolutions, first stage first (Staryu for Starmie, Charmander
// then Charmeleon for Charizard): every move one of them learns in a game, the
// member can know there (CONTEXT.md "Pre-evolution move"). Empty for a first
// stage or a member with no line; null when the member isn't in the chain.
export function preEvolutions(chain: EvolutionNode, memberId: number): Pick<EvolutionNode, "id" | "name" | "formLabel">[] | null {
	const path = pathTo(chain, memberId);
	return path === null ? null : path.slice(0, -1).map(({ id, name, formLabel }) => ({ id, name, formLabel }));
}

// How many of a strip's branches show as stages in `available` px: all of
// them when the whole line fits, else as many as fit beside the "+N" chip
// that holds the rest. Never fewer than none: a narrow card keeps its line
// and "+N" (the strip's own overflow clips what still doesn't fit).
export function shownBranchCount(available: number, stageWidth: number, moreWidth: number, stages: number, branches: number): number {
	if (branches === 0 || (stages + branches) * stageWidth <= available) return branches;
	const fits = Math.floor((available - moreWidth - stages * stageWidth) / stageWidth);
	return Math.max(0, Math.min(branches - 1, fits));
}

// Root to the node with `id`, or null when no node has it.
function pathTo(node: EvolutionNode, id: number): EvolutionNode[] | null {
	if (node.id === id) return [node];
	for (const child of node.children) {
		const rest = pathTo(child, id);
		if (rest) return [node, ...rest];
	}
	return null;
}

// Every node, a parent before its children, siblings in the chain's order.
function allNodes(node: EvolutionNode): EvolutionNode[] {
	return [node, ...node.children.flatMap(allNodes)];
}
