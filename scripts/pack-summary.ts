// What a new Data pack changes, per part: the counts and examples a person
// reads before committing it.

import type { ImageExceptions, PackChain, PackEncounters, PackLearnset, PackParts } from "../src/data/packParts";

// The parts as a pack holds them, and what the current pack may lack of them.
export interface PackContents {
	parts: PackParts;
	imageExceptions: ImageExceptions;
}
export type CurrentPack = Partial<PackParts> & { imageExceptions?: ImageExceptions };

export interface PartSummary {
	part: keyof PackParts | "imageExceptions";
	total: number;
	added: string[];
	removed: string[];
	// "{record}: {what changed}"
	changed: string[];
}

export function summarizePack(current: CurrentPack, { parts, imageExceptions }: PackContents): PartSummary[] {
	const of = <K extends keyof PackParts>(
		part: K,
		keyOf: (record: PackParts[K][number]) => string,
		describe: (before: PackParts[K][number], after: PackParts[K][number]) => string,
	) => summarize<PackParts[K][number]>(part, current[part] ?? [], parts[part], keyOf, describe);
	return [
		of("rows", (r) => r.pokemonName, changedFields),
		of("rowlessForms", (r) => r.pokemonName, changedFields),
		of("encounters", ([name, generation, region]) => `${name}, Gen ${generation}, ${region ?? "no region"}`, (was, now) => changedItems(places(was), places(now), "place order")),
		of("learnsets", ([name, versionGroup]) => `${name}, ${versionGroup}`, (was, now) => changedItems(learned(was), learned(now), "move order")),
		of("flavorTexts", ([name]) => name, ([, was], [, now]) => changedFields(was, now)),
		// The lowest id that shows it: each Pokémon shows one chain.
		of("chains", ([usedBy, chain]) => `${chain.name} line of #${usedBy[0]}`, (was, now) => changedFields(chainFields(was), chainFields(now))),
		of("forms", (f) => f.pokemonName, changedFields),
		of("moves", (m) => m.name, changedFields),
		of("abilities", (a) => a.name, changedFields),
		of("items", (i) => i.name, changedFields),
		of("typeChart", (era) => `from Gen ${era.generations[0]}`, changedFields),
		summarize("imageExceptions", Object.entries(current.imageExceptions ?? {}), Object.entries(imageExceptions), ([path]) => path, ([, was], [, now]) => `${was} -> ${now}`),
	];
}

function summarize<T>(
	part: PartSummary["part"],
	before: readonly T[],
	after: readonly T[],
	keyOf: (record: T) => string,
	describe: (before: T, after: T) => string,
): PartSummary {
	const old = new Map(before.map((record) => [keyOf(record), record]));
	const summary: PartSummary = { part, total: after.length, added: [], removed: [], changed: [] };
	for (const record of after) {
		const key = keyOf(record);
		const was = old.get(key);
		old.delete(key);
		if (was === undefined) summary.added.push(key);
		else if (JSON.stringify(was) !== JSON.stringify(record)) summary.changed.push(`${key}: ${describe(was, record)}`);
	}
	summary.removed.push(...old.keys());
	return summary;
}

// A value too long to read in a line is only named.
const LONGEST_VALUE = 120;

function changedFields(before: object, after: object): string {
	const text = (record: object, key: string) => JSON.stringify((record as Record<string, unknown>)[key]);
	const change = (key: string) => {
		const [was, now] = [text(before, key), text(after, key)];
		return Math.max(was?.length ?? 0, now?.length ?? 0) > LONGEST_VALUE ? `${key} changed` : `${key} ${was} -> ${now}`;
	};
	return [...new Set([...Object.keys(before), ...Object.keys(after)])]
		.filter((key) => text(before, key) !== text(after, key))
		.map(change)
		.join(", ") || "field order";
}

function changedItems(was: string[], now: string[], otherwise: string): string {
	return [
		...now.filter((item) => !was.includes(item)).map((item) => `+${item}`),
		...was.filter((item) => !now.includes(item)).map((item) => `-${item}`),
	].join(" ") || otherwise;
}

const places = (record: PackEncounters) => record[3].map((place) => JSON.stringify(place));
const learned = (record: PackLearnset) =>
	Object.entries(record[2]).flatMap(([method, moves]) => moves.map((move) => `${method} ${JSON.stringify(move)}`));
const chainFields = ([usedBy, chain]: PackChain) => ({ usedBy, chain });

const EXAMPLES = 5;

export function formatSummary(summary: PartSummary[]): string[] {
	return summary.flatMap(({ part, total, ...kinds }) => {
		const { added, removed, changed } = kinds;
		const examples = Object.entries({ added, removed, changed }).flatMap(([kind, items]) => [
			...items.slice(0, EXAMPLES).map((item) => `  ${kind}: ${item}`),
			...(items.length > EXAMPLES ? [`  ... and ${items.length - EXAMPLES} more`] : []),
		]);
		return [`${part}: ${total} records, ${added.length} added, ${removed.length} removed, ${changed.length} changed`, ...examples];
	});
}
