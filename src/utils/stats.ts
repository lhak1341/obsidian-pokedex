import type { DatedStats, StatBlock } from "../data/types";

// One scale for every stat bar (the detail screen's StatBars, Card view's
// tap panel and tile strip), so bars compare within a Pokemon and across them.
// 255 is the games' true ceiling, but scaling against it makes every
// ordinary stat (most sit well under half that) look barely filled.
// 200 comfortably covers all but a handful of real outliers (e.g.
// Chansey/Blissey's 250/255 HP) — those just cap at a full bar instead
// of overflowing it.
export const STAT_BAR_CEILING = 200;

// 0..1: a stat's bar against STAT_BAR_CEILING, capped at a full bar.
export function statBarFraction(value: number): number {
	return Math.min(value / STAT_BAR_CEILING, 1);
}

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
