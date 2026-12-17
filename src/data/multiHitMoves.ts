// How many times its listed power a multi-hit move lands on average, when every
// hit connects: PokeAPI's power is one hit's, so Bullet Seed (25) would read
// as weaker than Tackle. Hand-kept; a 2-to-5-hit move averages 3 (3.1 from Gen
// 5), and Triple Kick and Triple Axel grow by their own power each hit (1 + 2
// + 3). multiHitMoves.test.ts checks every name against the move names table.
const AVERAGE_HITS: Readonly<Record<string, number>> = {
	"arm-thrust": 3, barrage: 3, "bone-rush": 3, "bullet-seed": 3, "comet-punch": 3, "double-slap": 3, "fury-attack": 3, "fury-swipes": 3,
	"icicle-spear": 3, "pin-missile": 3, "rock-blast": 3, "scale-shot": 3, "spike-cannon": 3, "tail-slap": 3, "water-shuriken": 3,
	bonemerang: 2, "double-hit": 2, "double-iron-bash": 2, "double-kick": 2, "dragon-darts": 2, "dual-chop": 2, "dual-wingbeat": 2,
	"gear-grind": 2, "tachyon-cutter": 2, twineedle: 2, "twin-beam": 2,
	"surging-strikes": 3, "triple-dive": 3, "triple-kick": 6, "triple-axel": 6, "population-bomb": 10,
};

export const MULTI_HIT_MOVE_NAMES: readonly string[] = Object.keys(AVERAGE_HITS);

// By the move's PokeAPI name; 1 for a move that hits once.
export function averageHits(move: string): number {
	return AVERAGE_HITS[move] ?? 1;
}
