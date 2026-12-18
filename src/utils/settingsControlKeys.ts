// The settings tab's control-key routing, kept free of `obsidian` so it can be
// tested: getControlValue/setControlValue in settings.ts call only these two.
//
// The font-roles subpath, never `@lhak/style/obsidian-helpers`: that index
// loads `obsidian`, which has no runtime module under vitest.
import { FONT_ROLE_KEYS, FONT_ROLES } from "@lhak/style/obsidian-helpers/font-roles";
import type { ViewSettings } from "../data/types";

// Every key a control may name: the View settings half only. A Local
// preference key (favoritePokemonIds, …) is refused, since a write through
// saveSettings never reaches the other leaves' LocalPreferences mirrors
// (ADR-0012). A Record, so a new ViewSettings field fails typecheck until it
// is listed here.
const CONTROL_KEYS: Record<keyof ViewSettings, true> = {
	fontHeading: true,
	fontHeadingCustom: true,
	fontBody: true,
	fontBodyCustom: true,
	fontMono: true,
	fontMonoCustom: true,
	enabledGenerations: true,
	spriteStyle: true,
	gridDensity: true,
	defaultSortColumn: true,
	useTypeIcons: true,
	useCategoryIcons: true,
	activeGen: true,
	reduceMotion: true,
	teamFolder: true,
};

// What the tab must do after a write, besides saving.
export interface ControlEffects {
	// Which large images count as cached depends on the Sprite style's render
	// (getCacheStatus), so every generation row re-reads its status.
	refreshCacheStatuses: boolean;
	// A font source switch shows or hides its custom-family row.
	refreshVisibility: boolean;
}

// Obsidian types a control key as any string; a typo would otherwise read
// undefined, or save a junk field, without a sound.
function assertControlKey(key: string): asserts key is keyof ViewSettings {
	if (!Object.prototype.hasOwnProperty.call(CONTROL_KEYS, key)) throw new Error(`Pokedex: unknown setting key "${key}"`);
}

export function readControlValue(settings: ViewSettings, key: string): unknown {
	assertControlKey(key);
	const value = settings[key];
	// The dropdown's option keys are strings; activeGen is stored as a number.
	return key === "activeGen" ? String(value) : value;
}

// Writes into `settings` in place: the plugin's object is shared with
// LocalPreferences, so replacing it would drop the Local preferences it holds.
export function writeControlValue(settings: ViewSettings, key: string, value: unknown): ControlEffects {
	assertControlKey(key);
	const record = settings as unknown as Record<string, unknown>;
	if (key === "activeGen") record[key] = Number(value);
	else if (typeof value === "string" && FONT_ROLES.some((role) => FONT_ROLE_KEYS[role].custom === key)) record[key] = value.trim();
	else record[key] = value;
	return {
		refreshCacheStatuses: key === "spriteStyle",
		refreshVisibility: FONT_ROLES.some((role) => FONT_ROLE_KEYS[role].source === key),
	};
}
