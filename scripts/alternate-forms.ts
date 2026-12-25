// The alternate forms that get a browse row of their own (CONTEXT.md "Alternate
// form"), and the default forms named to tell them from those. Both are keyed
// by the full PokeAPI pokemon name: REGIONAL_FORMS' name endings would not do,
// since "-female" alone spans three generations. Only the pack's builder reads
// these; a row carries the answer as formLabel and generationId. A form here also
// keeps the evolutions PokeAPI gates on it to itself, so adding one can cut its
// default form's chain (chainOfForm in normalize.ts).
//
// A form is here when all four hold (#112, every variety compared on data
// 2026-12-26):
// 1. PokeAPI has a /pokemon record for it.
// 2. A player can have it outside battle. PokeAPI's is_battle_only decides, but
//    is wrong for Minior's cores (battle only) and Eternamax Eternatus (never a
//    player's).
// 3. Its types, stats, abilities or moves differ from the default form's.
//    Costumed Pikachu (one contest move) and the Sinnoh and Kalos caps (extra
//    moves that look like PokeAPI's mistake) are left out all the same.
// 4. It is more than the same look with another ability: not Own Tempo
//    Rockruff, Battle Bond Greninja or Power Construct Zygarde.
// Mega, Gigantamax and Totem forms are never here.

export interface AlternateForm {
	label: string;
	// The generation that introduced the form, not its species'.
	generationId: number;
}

export const ALTERNATE_FORMS: Record<string, AlternateForm> = {
	"pikachu-starter": { label: "Partner", generationId: 7 },
	"eevee-starter": { label: "Partner", generationId: 7 },
	"deoxys-attack": { label: "Attack", generationId: 3 },
	"deoxys-defense": { label: "Defense", generationId: 3 },
	"deoxys-speed": { label: "Speed", generationId: 3 },
	"wormadam-sandy": { label: "Sandy", generationId: 4 },
	"wormadam-trash": { label: "Trash", generationId: 4 },
	"rotom-heat": { label: "Heat", generationId: 4 },
	"rotom-wash": { label: "Wash", generationId: 4 },
	"rotom-frost": { label: "Frost", generationId: 4 },
	"rotom-fan": { label: "Fan", generationId: 4 },
	"rotom-mow": { label: "Mow", generationId: 4 },
	"dialga-origin": { label: "Origin", generationId: 8 },
	"palkia-origin": { label: "Origin", generationId: 8 },
	"giratina-origin": { label: "Origin", generationId: 4 },
	"shaymin-sky": { label: "Sky", generationId: 4 },
	"basculin-blue-striped": { label: "Blue-Striped", generationId: 5 },
	"basculin-white-striped": { label: "White-Striped", generationId: 8 },
	"tornadus-therian": { label: "Therian", generationId: 5 },
	"thundurus-therian": { label: "Therian", generationId: 5 },
	"landorus-therian": { label: "Therian", generationId: 5 },
	"kyurem-black": { label: "Black", generationId: 5 },
	"kyurem-white": { label: "White", generationId: 5 },
	// In X and Y's data, though first obtainable in Legends: Z-A.
	"floette-eternal": { label: "Eternal", generationId: 6 },
	"meowstic-female": { label: "Female", generationId: 6 },
	"pumpkaboo-small": { label: "Small", generationId: 6 },
	"pumpkaboo-large": { label: "Large", generationId: 6 },
	"pumpkaboo-super": { label: "Super", generationId: 6 },
	"gourgeist-small": { label: "Small", generationId: 6 },
	"gourgeist-large": { label: "Large", generationId: 6 },
	"gourgeist-super": { label: "Super", generationId: 6 },
	"hoopa-unbound": { label: "Unbound", generationId: 6 },
	"zygarde-10": { label: "10%", generationId: 7 },
	"oricorio-pom-pom": { label: "Pom-Pom", generationId: 7 },
	"oricorio-pau": { label: "Pa'u", generationId: 7 },
	"oricorio-sensu": { label: "Sensu", generationId: 7 },
	"lycanroc-midnight": { label: "Midnight", generationId: 7 },
	"lycanroc-dusk": { label: "Dusk", generationId: 7 },
	"necrozma-dusk": { label: "Dusk Mane", generationId: 7 },
	"necrozma-dawn": { label: "Dawn Wings", generationId: 7 },
	"toxtricity-low-key": { label: "Low Key", generationId: 8 },
	"indeedee-female": { label: "Female", generationId: 8 },
	"urshifu-rapid-strike": { label: "Rapid Strike", generationId: 8 },
	"calyrex-ice": { label: "Ice Rider", generationId: 8 },
	"calyrex-shadow": { label: "Shadow Rider", generationId: 8 },
	"basculegion-female": { label: "Female", generationId: 8 },
	"enamorus-therian": { label: "Therian", generationId: 8 },
	"ursaluna-bloodmoon": { label: "Bloodmoon", generationId: 9 },
	"oinkologne-female": { label: "Female", generationId: 9 },
	"squawkabilly-yellow-plumage": { label: "Yellow Plumage", generationId: 9 },
	"squawkabilly-white-plumage": { label: "White Plumage", generationId: 9 },
	"gimmighoul-roaming": { label: "Roaming", generationId: 9 },
	"ogerpon-wellspring-mask": { label: "Wellspring Mask", generationId: 9 },
	"ogerpon-hearthflame-mask": { label: "Hearthflame Mask", generationId: 9 },
	"ogerpon-cornerstone-mask": { label: "Cornerstone Mask", generationId: 9 },
};

export function alternateForm(pokemonName: string): AlternateForm | undefined {
	return pokemonName in ALTERNATE_FORMS ? ALTERNATE_FORMS[pokemonName] : undefined;
}

// The label these tables give a Pokémon, null for one in neither.
export function handKeptLabel(pokemonName: string): string | null {
	return alternateForm(pokemonName)?.label ?? (pokemonName in DEFAULT_FORM_LABELS ? DEFAULT_FORM_LABELS[pokemonName] : null);
}

// The default forms with a row above beside them, where the games name them.
// The rest keep the plain name (Rotom, Dialga, Kyurem, Ursaluna), Floette too:
// "Red" is only its flower's colour.
export const DEFAULT_FORM_LABELS: Record<string, string> = {
	"deoxys-normal": "Normal",
	"wormadam-plant": "Plant",
	"giratina-altered": "Altered",
	"shaymin-land": "Land",
	"basculin-red-striped": "Red-Striped",
	"tornadus-incarnate": "Incarnate",
	"thundurus-incarnate": "Incarnate",
	"landorus-incarnate": "Incarnate",
	"enamorus-incarnate": "Incarnate",
	"meowstic-male": "Male",
	"pumpkaboo-average": "Average",
	"gourgeist-average": "Average",
	"zygarde-50": "50%",
	hoopa: "Confined",
	"oricorio-baile": "Baile",
	"lycanroc-midday": "Midday",
	"toxtricity-amped": "Amped",
	"indeedee-male": "Male",
	"urshifu-single-strike": "Single Strike",
	"basculegion-male": "Male",
	"oinkologne-male": "Male",
	"squawkabilly-green-plumage": "Green Plumage",
	gimmighoul: "Chest",
	ogerpon: "Teal Mask",
};
