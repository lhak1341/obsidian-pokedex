import { CATEGORY_EXCEPTIONS, VERSION_GROUP_RELEASE_ORDER } from "../data/constants";
import type { MoveDetail, MovePastValues } from "../data/types";

export type MoveForGame = Pick<MoveDetail, "type" | "category" | "power" | "accuracy" | "pp">;

// A group not in the list counts as later than every listed one: it is a game
// newer than this build, so its changes still give the shown games their old
// values.
function releaseIndex(versionGroup: string): number {
	const index = VERSION_GROUP_RELEASE_ORDER.indexOf(versionGroup);
	return index === -1 ? VERSION_GROUP_RELEASE_ORDER.length : index;
}

// What one game (a version group, the move table's Shown game) shows for a
// move. The Data pack's MoveDetail holds PokeAPI's values; anything that differs by
// game is decided here, as the move view resolves a row (resolveMoveView).
//
// Each past entry holds the values from before its game changed them, null for
// a field it left alone. So each field takes its value from the first change
// after the shown game that touched it, else the current one. An old "none" is
// null as well (MovePastValues), so it shows the later value instead.
export function resolveMoveForGame(name: string, detail: MoveDetail, versionGroup: string): MoveForGame {
	const shownIndex = releaseIndex(versionGroup);
	const laterChanges = detail.pastValues
		.filter((past) => releaseIndex(past.versionGroup) > shownIndex)
		.sort((a, b) => releaseIndex(a.versionGroup) - releaseIndex(b.versionGroup));
	const pastValue = <K extends keyof MovePastValues>(field: K) =>
		laterChanges.find((past) => past[field] !== null)?.[field];

	const exception = CATEGORY_EXCEPTIONS[versionGroup]?.[name];
	return {
		type: pastValue("type") ?? detail.type,
		category: exception?.category ?? detail.category,
		// null is the exception's "no power"; only a missing key leaves it alone.
		power: exception?.power !== undefined ? exception.power : (pastValue("power") ?? detail.power),
		accuracy: pastValue("accuracy") ?? detail.accuracy,
		pp: pastValue("pp") ?? detail.pp,
	};
}
