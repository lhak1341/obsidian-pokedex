import { describe, expect, it } from "vitest";
import { makeEvolutionNode } from "./__fixtures__/rows";
import { collectChainIds } from "./chainIds";

describe("collectChainIds", () => {
	it("lists every member of a forked chain, root first and each branch to its end", () => {
		const chain = makeEvolutionNode({
			id: 1,
			children: [makeEvolutionNode({ id: 2, children: [makeEvolutionNode({ id: 3 })] }), makeEvolutionNode({ id: 4 })],
		});
		expect(collectChainIds(chain)).toEqual([1, 2, 3, 4]);
	});
});
