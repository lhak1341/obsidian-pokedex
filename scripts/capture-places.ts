// Where a Pokémon is caught, from PokeAPI's encounter and location records.
// Shared by the Data pack's builder (pack-builder.ts) and the older
// generate-encounters.ts, whose table the plugin no longer reads.

import { VERSION_TO_GENERATION } from "../src/data/constants";
import type { CapturePlace } from "../src/data/packParts";
import type { NamedApiResource } from "../src/data/types";

export interface RawLocation {
	region: NamedApiResource | null;
	areas: NamedApiResource[];
}

interface RawEncounterDetail {
	method: NamedApiResource;
	condition_values: NamedApiResource[];
}

export interface RawEncounter {
	location_area: NamedApiResource;
	version_details: { version: NamedApiResource; encounter_details: RawEncounterDetail[] }[];
}

// A handful of species aren't found by a wild encounter roll at all — PokeAPI
// tags the location-area "encounter" itself with a non-"walk" method:
// "npc-trade" (Jynx in Gen 1/3: trade a Poliwhirl for it in Cerulean City,
// carrying a condition_value named "trade-{species}" instead of an encounter
// rate), "gift" (a starter or other NPC hand-off — no separate "starter"
// method exists in PokeAPI's encounter-method list, so a starter and an
// ordinary story-gift are indistinguishable from this data alone), and
// "gift-egg" (an NPC hands over an egg, not the Pokemon itself). Every other
// method in PokeAPI's list (fishing rods, surf, headbutt, static, hordes,
// raids, ...) still means "this location is genuinely where you get it," so
// only these three change what the Capture section should say — "Trade
// Poliwhirl @ Cerulean City" / "Gift @ Pallet Town" / "Egg @ Some Town"
// instead of the bare, misleading place name.
function acquisition(details: RawEncounterDetail[]): Pick<CapturePlace, "method" | "tradeFor"> {
	for (const detail of details) {
		if (detail.method.name !== "npc-trade") continue;
		const trade = detail.condition_values.find((c) => c.name.startsWith("trade-"));
		if (trade) return { method: "trade", tradeFor: trade.name.slice("trade-".length) };
	}
	if (details.some((d) => d.method.name === "gift-egg")) return { method: "egg", tradeFor: null };
	if (details.some((d) => d.method.name === "gift")) return { method: "gift", tradeFor: null };
	return { method: null, tradeFor: null };
}

// Region comes from a real PokeAPI field (Location.region), NOT guessed from
// a "kanto-"/"hoenn-" name prefix — PokeAPI only adds that prefix to a
// location-area's own slug when disambiguation is actually needed (Kanto's
// "route-10" vs Hoenn's own "route-110"), so an unambiguously-named Hoenn
// place like "mirage-tower-area" carries no region prefix in its name at
// all and would silently fall out of every region grouping under a
// prefix-guessing approach (caught live: Sandshrew's Gen 3 Hoenn group
// dropped "Mirage Tower" into its own headerless group instead of merging it
// under "Hoenn"). Building areaName -> region from every Location resource's
// own `areas` list sidesteps that entirely.
export function regionsByArea(locations: Iterable<RawLocation>): Map<string, string> {
	const regions = new Map<string, string>();
	for (const location of locations) {
		if (!location.region) continue; // a handful of PokeAPI locations carry no region at all
		for (const area of location.areas) regions.set(area.name, location.region.name);
	}
	return regions;
}

// Each place once per generation, by generation then name. Games the app has
// no tab for (Gens 1-2, spin-offs) are left out.
export function capturePlaces(encounters: RawEncounter[], regions: ReadonlyMap<string, string>): CapturePlace[] {
	const distinct = new Map<string, CapturePlace>();
	for (const { location_area: { name }, version_details } of encounters) {
		for (const { version, encounter_details } of version_details) {
			const generationId = VERSION_TO_GENERATION[version.name];
			if (generationId === undefined) continue;
			distinct.set(`${name}:${generationId}`, {
				name,
				generationId,
				region: regions.get(name) ?? null,
				...acquisition(encounter_details),
			});
		}
	}
	return [...distinct.values()].sort((a, b) => a.generationId - b.generationId || a.name.localeCompare(b.name));
}
