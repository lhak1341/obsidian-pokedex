import type { DatedStats, StatBlock } from "../data/types";

export function totalStat(stats: StatBlock): number {
	return stats.hp + stats.attack + stats.defense + stats.specialAttack + stats.specialDefense + stats.speed;
}

// The six values as they were at the Active Gen. Each stat takes the earliest
// past entry that still held at that generation, else today's value. So a
// generation older than a pokemon (or a Mega form) shows its oldest known ones.
export function resolveDatedStats({ current, past }: DatedStats, activeGen: number): StatBlock {
	// Latest first, so the earliest entry that applies is spread last and wins.
	return past
		.filter((entry) => entry.throughGen >= activeGen)
		.reduceRight<StatBlock>((stats, entry) => ({ ...stats, ...entry.values }), current);
}
