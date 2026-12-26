import type { PokedexTableRow } from "../data/types";

// Dex navigation (CONTEXT.md): the rows prev/next step to from the open
// Pokémon. `rows` is the enabled generations' (PokedexApp), so a number with no
// row on is skipped. The open Pokémon needs no row in it: it is placed by its
// dex number alone, since a form's row can be on while its default row is off
// (Alolan Rattata without Gen 1), and an evolution card opens a Pokémon whose
// generation is off.
export function getAdjacentDexEntries(
	rows: PokedexTableRow[],
	open: Pick<PokedexTableRow, "dexNumber" | "formLabel">,
): { prev: PokedexTableRow | null; next: PokedexTableRow | null } {
	let prev = -Infinity;
	let next = Infinity;
	for (const { dexNumber } of rows) {
		if (dexNumber < open.dexNumber) prev = Math.max(prev, dexNumber);
		if (dexNumber > open.dexNumber) next = Math.min(next, dexNumber);
	}
	return { prev: landingRow(rows, prev, open.formLabel), next: landingRow(rows, next, open.formLabel) };
}

// The same form where the species has it (Hisuian Growlithe to Hisuian
// Arcanine), so stepping doesn't drop the user out of the form they browse;
// else the lowest id that is on. That is the default row whenever it is on, as
// its id is its dex number and every form's is above 10000.
function landingRow(rows: PokedexTableRow[], dexNumber: number, formLabel: string | null): PokedexTableRow | null {
	const candidates = rows.filter((row) => row.dexNumber === dexNumber).sort((a, b) => a.id - b.id);
	const sameForm = formLabel === null ? undefined : candidates.find((row) => row.formLabel === formLabel);
	return sameForm ?? candidates[0] ?? null;
}
