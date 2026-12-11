import { CATEGORY_EXCEPTIONS } from "../data/constants";
import type { MoveCategory, MoveDetail } from "../data/types";

export interface MoveForGame {
	category: MoveCategory;
}

// What one game (a version group, the move table's Shown game) shows for a
// move. The cached MoveDetail holds PokeAPI's values; anything that differs by
// game is decided here, as the row is drawn.
export function resolveMoveForGame(name: string, detail: MoveDetail, versionGroup: string): MoveForGame {
	const exception = CATEGORY_EXCEPTIONS[versionGroup]?.[name];
	return { category: exception?.category ?? detail.category };
}
