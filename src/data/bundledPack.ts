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

// The committed Data pack as main.js carries it: main.ts gives it to the
// repository, and the name lookups and type chart read it themselves
// (moveNames.ts, typeChart.ts and kin), each part at its first lookup. Nothing
// the pack's builder imports may import this, or it reads what it writes.
export const bundledPack = new DataPack({
	abilities, chains, encounters, flavorTexts, forms, items, learnsets, moves, rowlessForms, rows, typeChart,
}, info.imageExceptions);

// The Data pack's label: the ISO day of the PokeAPI data it was built from.
export const BUNDLED_PACK_DATE = info.date;
