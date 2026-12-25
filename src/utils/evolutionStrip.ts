import type { EvolutionNode, PokedexTableRow } from "../data/types";
import { pokemonNameText } from "./pokemonDisplay";

// The evolution-line strip on a Team member's roster card (CONTEXT.md "Team
// member"): the stages to draw, the member's own ringed, and the branches a
// "+N" chip opens. Tapping a stage rewrites that member's slot in place
// (teamNote's replaceTeamMember), so a stage carries the PokeAPI name it
// writes. DOM-free: the chain is the repository's getScopedEvolutionChain, already
// scoped to the member's own variety, so a regional form follows its own
// line (Alolan Rattata to Alolan Raticate).

export interface StripStage {
	// The PokeAPI pokemon id, which finds the stage's browse row and its sprite
	// (Sprite.svelte), so a stage with no row still has a picture.
	id: number;
	// The stage's browse row's PokeAPI name, the one spelling a slot is
	// rewritten to; null when no row is loaded for it (its generation turned
	// off, or the table still loading), so it is drawn but can't be chosen.
	pokemonName: string | null;
	// Its name and form label, as a browse row has them, for
	// formatPokemonDisplayName / pokemonNameText.
	name: string;
	formLabel: string | null;
	// The member itself.
	current: boolean;
	// Introduced after the team's generation: marked "not in Gen N", still
	// choosable. False when the team has no generation or the row isn't loaded.
	laterGeneration: boolean;
}

// The stage's name as text no CSS capitalizes (its title, a "+N" menu item),
// and why it is dashed or can't be chosen.
export function stageTitle(stage: StripStage, generation: number | null): string {
	const name = pokemonNameText(stage);
	if (stage.laterGeneration) return `${name} · not in Gen ${generation ?? ""}`;
	return stage.pokemonName === null ? `${name} · not loaded` : name;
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
// chain it was given.
export function evolutionStrip(
	chain: EvolutionNode,
	memberId: number,
	rowsById: ReadonlyMap<number, PokedexTableRow>,
	teamGeneration: number | null,
): EvolutionStrip | null {
	if (chain.children.length === 0) return null;
	const path = pathTo(chain, memberId);
	if (path === null) return null;

	// Past the member, the line continues in the strip while it is a single path.
	let tail = path[path.length - 1];
	while (tail.children.length === 1) {
		tail = tail.children[0];
		path.push(tail);
	}
	const shown = new Set(path);
	const stage = (node: EvolutionNode): StripStage => {
		const row = rowsById.get(node.id) ?? null;
		return {
			id: node.id,
			pokemonName: row?.pokemonName ?? null,
			name: (row ?? node).name,
			formLabel: (row ?? node).formLabel,
			current: node.id === memberId,
			laterGeneration: row !== null && teamGeneration !== null && row.generationId > teamGeneration,
		};
	};
	return {
		stages: path.map(stage),
		branches: allNodes(chain).filter((node) => !shown.has(node)).map(stage),
	};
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
