import { inflateSync } from "fflate";
import type { PackParts } from "./packParts";

// Each part as scripts/compress-pack.ts puts it into main.js: its JSON lines,
// deflated, in base64.
export type CompressedPack = Record<keyof PackParts, string>;

// What the repository needs of the pack, so a test can pass plain records.
export type PackRecords = Pick<DataPack, "records">;

// Reads the Data pack (CONTEXT.md) that ships inside main.js. Synchronous, so
// nothing that reads it has a loading or a failed state. A part is inflated
// when first asked for and kept for the session: opening the table must not pay
// for the learnsets, 7 of the pack's 10 MB. fflate rather than
// DecompressionStream, which iOS lacks before 16.4 and is asynchronous.
export class DataPack {
	private decoded: Partial<PackParts> = {};

	constructor(private compressed: CompressedPack) {}

	records<Part extends keyof PackParts>(part: Part): PackParts[Part] {
		const held: PackParts[Part] | undefined = this.decoded[part];
		if (held) return held;
		const records = parseLines(inflate(this.compressed[part])) as PackParts[Part];
		this.decoded[part] = records;
		return records;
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
