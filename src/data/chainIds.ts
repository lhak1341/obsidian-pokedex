import type { EvolutionNode } from "./types";

// Flattens an evolution chain tree down to the ids of every member (the
// currently-viewed Pokemon and every branch of its evolution family): its Chain
// members (CONTEXT.md).
export function collectChainIds(node: EvolutionNode, ids: number[] = []): number[] {
	ids.push(node.id);
	for (const child of node.children) collectChainIds(child, ids);
	return ids;
}
