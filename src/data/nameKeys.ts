// How a written name is matched, apart from the tables it is matched in, so the
// Data pack's builder can read the rule without importing what it writes.

// Letters and digits only, lower-cased: "King’s Rock", "kings-rock" and
// "Kings Rock" are one key. No two moves, abilities or items share one, but
// for SHARED_ABILITY_KEYS (generationTables.test.ts).
export const itemKey = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

// The one key two abilities may share (#69): As One is one English name for
// two abilities, one per rider. The shared key matches neither, so a bare "As
// One" is never guessed at; each slug still matches its own. The generator and
// the pack builder refuse any other shared key, and this one once it stops
// being shared.
export const SHARED_ABILITY_KEYS: Readonly<Record<string, readonly string[]>> = {
	asone: ["as-one-glastrier", "as-one-spectrier"],
};
