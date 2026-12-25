// What a move does for a team beyond its damage (CONTEXT.md "Team role"),
// hand-kept and dated by generation: PokeAPI has no such grouping the plugin
// caches. A bare name plays the role wherever the move exists; a dated one
// only from that generation on. moveRoles.test.ts checks every name against
// the Data pack's moves.
//
// `description` is what the Roles panel's Info popover says: what the role is
// for, true in every generation.
//
// Left out on purpose: moves that only do it by chance or in some weather or
// terrain (Scald's burn, Grassy Glide), and draining attacks (Giga Drain).

export type RoleKey = "hazard" | "removal" | "recovery" | "status" | "setup" | "pivot" | "priority";

type RoleMove = string | { move: string; from: number };

export const TEAM_ROLES: readonly { key: RoleKey; label: string; description: string; moves: readonly RoleMove[] }[] = [
	{
		key: "hazard",
		label: "Entry hazards",
		description: "Sets traps on the opponent's side that hurt or weaken Pokémon as they switch in.",
		moves: ["spikes", "toxic-spikes", "stealth-rock", "sticky-web", "stone-axe", "ceaseless-edge"],
	},
	{
		key: "removal",
		label: "Hazard removal",
		description: "Clears entry hazards off your own side, so your team can switch freely.",
		// Defog cleared only the target's side until Gen 6, which takes away the
		// team's own hazards.
		moves: ["rapid-spin", "mortal-spin", "tidy-up", { move: "defog", from: 6 }],
	},
	{
		key: "recovery",
		label: "Recovery",
		description: "Restores HP, so a member can keep coming back in.",
		moves: [
			"recover", "soft-boiled", "rest", "milk-drink", "synthesis", "moonlight", "morning-sun", "wish", "slack-off", "roost", "heal-order",
			"shore-up", "strength-sap", "jungle-healing", "life-dew", "lunar-blessing",
		],
	},
	{
		key: "status",
		label: "Status",
		description: "Cripples an opponent with a status condition: a burn, paralysis, poison or sleep.",
		moves: [
			"thunder-wave", "stun-spore", "glare", "nuzzle", "toxic", "toxic-thread", "poison-powder", "poison-gas", "will-o-wisp",
			"sleep-powder", "spore", "hypnosis", "sing", "lovely-kiss", "grass-whistle", "yawn", "dark-void",
		],
	},
	{
		key: "setup",
		label: "Stat boosts",
		description: "Raises the user's own stats, so it hits harder, moves first or takes hits better.",
		moves: [
			"swords-dance", "dragon-dance", "nasty-plot", "calm-mind", "bulk-up", "quiver-dance", "shell-smash", "coil", "work-up", "hone-claws",
			"shift-gear", "tail-glow", "belly-drum", "curse", "growth", "agility", "rock-polish", "autotomize", "geomancy", "amnesia",
			"iron-defense", "acid-armor", "barrier", "cotton-guard", "cosmic-power", "howl", "meditate", "sharpen", "power-up-punch",
			"flame-charge", "no-retreat", "clangorous-soul", "victory-dance", "fillet-away", "tidy-up",
		],
	},
	{
		key: "pivot",
		label: "Pivoting",
		description: "Switches the user out as part of the move, bringing a teammate in and keeping the pressure on.",
		// Teleport only fled a wild battle until Gen 8.
		moves: ["u-turn", "volt-switch", "flip-turn", "parting-shot", "baton-pass", "chilly-reception", "shed-tail", { move: "teleport", from: 8 }],
	},
	{
		key: "priority",
		label: "Priority",
		description: "Moves before faster Pokémon, to finish off a weakened one.",
		moves: [
			"quick-attack", "mach-punch", "extreme-speed", "fake-out", "ice-shard", "bullet-punch", "shadow-sneak", "aqua-jet", "vacuum-wave",
			"sucker-punch", "accelerock", "water-shuriken", "first-impression", "jet-punch", "thunderclap",
		],
	},
];

const ROLES_BY_MOVE = new Map<string, { role: RoleKey; from: number }[]>();
for (const { key, moves } of TEAM_ROLES) {
	for (const entry of moves) {
		const { move, from } = typeof entry === "string" ? { move: entry, from: 1 } : entry;
		ROLES_BY_MOVE.set(move, [...(ROLES_BY_MOVE.get(move) ?? []), { role: key, from }]);
	}
}

// The roles a move (by its PokeAPI name) plays in a generation, [] for none.
export function moveRoles(move: string, generation: number): RoleKey[] {
	return (ROLES_BY_MOVE.get(move) ?? []).filter(({ from }) => from <= generation).map(({ role }) => role);
}
