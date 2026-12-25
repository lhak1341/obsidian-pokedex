import abilities from "./pack/abilities.jsonl";
import chains from "./pack/chains.jsonl";
import encounters from "./pack/encounters.jsonl";
import flavorTexts from "./pack/flavorTexts.jsonl";
import forms from "./pack/forms.jsonl";
import items from "./pack/items.jsonl";
import learnsets from "./pack/learnsets.jsonl";
import moves from "./pack/moves.jsonl";
import info from "./pack/pack.json";
import rowlessForms from "./pack/rowlessForms.jsonl";
import rows from "./pack/rows.jsonl";
import typeChart from "./pack/typeChart.jsonl";
import { DataPack } from "./DataPack";

// The committed Data pack as main.js carries it. Only main.ts imports this:
// the .jsonl imports resolve through esbuild alone (scripts/compress-pack.ts),
// so a test that reached it would fail to load.
export const bundledPack = new DataPack({
	abilities, chains, encounters, flavorTexts, forms, items, learnsets, moves, rowlessForms, rows, typeChart,
}, info.imageExceptions);
