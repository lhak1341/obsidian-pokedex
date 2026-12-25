import { inflateSync } from "fflate";
import type { ImageExceptions, PackParts } from "./packParts";

// Each part as scripts/compress-pack.ts puts it into main.js: its JSON lines,
// deflated, in base64.
export type CompressedPack = Record<keyof PackParts, string>;

// The parts read one Pokémon at a time (recordsNamed): each record starts with
// its Pokémon's name, and one Pokémon's stand together, as the builder writes them.
export type NamedPart = "learnsets" | "flavorTexts";

// What the repository needs of the pack, so a test can pass plain records.
export type PackRecords = Pick<DataPack, "records" | "recordsNamed" | "imageExceptions">;

// Reads the Data pack (CONTEXT.md) that ships inside main.js. Synchronous, so
// nothing that reads it has a loading or a failed state. A part is inflated
// when first asked for and kept for the session: opening the table must not pay
// for the learnsets, 7 of the pack's 10 MB. fflate rather than
// DecompressionStream, which iOS lacks before 16.4 and is asynchronous.
export class DataPack {
	private decoded: Partial<PackParts> = {};
	private texts: Partial<Record<NamedPart, string>> = {};

	constructor(private compressed: CompressedPack, readonly imageExceptions: ImageExceptions) {}

	records<Part extends keyof PackParts>(part: Part): PackParts[Part] {
		const held: PackParts[Part] | undefined = this.decoded[part];
		if (held) return held;
		const records = parseLines(inflate(this.compressed[part])) as PackParts[Part];
		this.decoded[part] = records;
		return records;
	}

	// One Pokémon's records of a part, by its PokeAPI name; none for a name the
	// part lacks. The part is inflated once and only these lines are parsed:
	// all the learnsets parsed at once would hold 500,000 moves in memory.
	recordsNamed<Part extends NamedPart>(part: Part, pokemonName: string): PackParts[Part] {
		const text = (this.texts[part] ??= inflate(this.compressed[part]));
		const start = `[${JSON.stringify(pokemonName)},`;
		const from = text.startsWith(start) ? 0 : text.indexOf(`\n${start}`) + 1;
		let to = from;
		while (text.startsWith(start, to)) to = text.indexOf("\n", to) + 1;
		return parseLines(text.slice(from, to)) as PackParts[Part];
	}
}

function inflate(base64: string): string {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return new TextDecoder().decode(inflateSync(bytes));
}

// One record per line. JSON escapes a line break inside a string, so every one
// here ends a record, and the lines parse as one array, in one call.
function parseLines(text: string): unknown {
	return JSON.parse(`[${text.trimEnd().replace(/\n/g, ",")}]`);
}
