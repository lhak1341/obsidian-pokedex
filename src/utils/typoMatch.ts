import { TYPE_NAMES } from "../data/constants";

// Typo tolerance (CONTEXT.md): how far a mistyped search is from a name.

// The fewest single-letter edits (a letter missing, extra or wrong, or two
// neighbours swapped) that turn \`query\` into some run of letters inside
// \`name\`: 0 when the query is already inside it, so "gyrad" is 1 from
// "gyarados" (a half-typed name with a typo still finds it). Both are
// expected lower-cased. Sellers' approximate substring match: a free start
// (row 0 is all zeros) and a free end (the minimum over the last row), with
// the optimal-string-alignment swap.
export function typoDistance(query: string, name: string): number {
	let before: number[] = [];
	let previous: number[] = new Array<number>(name.length + 1).fill(0);
	for (let i = 1; i <= query.length; i++) {
		const current: number[] = [i];
		for (let j = 1; j <= name.length; j++) {
			const substitution = previous[j - 1] + (query[i - 1] === name[j - 1] ? 0 : 1);
			let cost = Math.min(previous[j] + 1, current[j - 1] + 1, substitution);
			if (i > 1 && j > 1 && query[i - 1] === name[j - 2] && query[i - 2] === name[j - 1]) {
				cost = Math.min(cost, before[j - 2] + 1);
			}
			current.push(cost);
		}
		before = previous;
		previous = current;
	}
	return Math.min(...previous);
}

// How many typos a query may carry and still match: none below five letters
// (a short query one letter off matches dozens of names), one up to seven,
// two from eight. None for a query with a digit, which is a dex number search,
// nor for a type word, which the Type suggestion offers as a filter ("water"
// matched no name, and fell back to Caterpie and Wattrel).
export function typoAllowance(query: string): number {
	const word = query.trim().toLowerCase();
	if (/\d/.test(word) || word.length < 5) return 0;
	if (TYPE_NAMES.some((type) => type === word)) return 0;
	return word.length < 8 ? 1 : 2;
}

// The candidate whose text is closest to a misspelt name, by Typo tolerance's
// own distance and allowance, so a suggestion follows the search's rules:
// none for a short or numeric name, and none further off than a search would
// match. Ties go to the text nearest in length (a typo, not a completion),
// then to the earlier candidate. Each text is expected lower-cased; its value
// is what the caller suggests (a member's name, a move's record).
export function closestName<T>(written: string, candidates: Iterable<readonly [text: string, value: T]>): T | null {
	const allowance = typoAllowance(written);
	let best: { value: T; typos: number; lengthGap: number } | null = null;
	for (const [text, value] of candidates) {
		const typos = typoDistance(written, text);
		if (typos > allowance) continue;
		const lengthGap = Math.abs(text.length - written.length);
		if (!best || typos < best.typos || (typos === best.typos && lengthGap < best.lengthGap)) best = { value, typos, lengthGap };
	}
	return best ? best.value : null;
}
