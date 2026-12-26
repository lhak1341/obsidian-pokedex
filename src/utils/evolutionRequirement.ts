import { itemText } from "../data/itemNames";
import { moveText } from "../data/moveNames";
import type { EvolutionNode } from "../data/types";

function findEvolutionNode(node: EvolutionNode, id: number): EvolutionNode | null {
	if (node.id === id) return node;
	for (const child of node.children) {
		const found = findEvolutionNode(child, id);
		if (found) return found;
	}
	return null;
}

// Level(s) at which `id` next evolves, read off the matching node's own
// children within the whole-family `root` tree — each child's minLevel
// describes how IT was reached from its parent (see EvolutionNode),
// not how `id` itself was reached. Empty for a final-stage member, or one
// that only evolves via item/trade (no level threshold to show). Deduped and
// sorted ascending since a branching evolution (e.g. Tyrogue) can have
// several children sharing the same level.
export function nextEvolutionLevels(root: EvolutionNode, id: number): number[] {
	const node = findEvolutionNode(root, id);
	if (!node) return [];
	const levels = node.children
		.map((child) => child.minLevel)
		.filter((level): level is number => level != null);
	return [...new Set(levels)].sort((a, b) => a - b);
}

function capitalize(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

// "low key" -> "Low Key": a sibling card's label is lowercase, capitalized by CSS
// where it is a card name, but here it sits inside a plain method label.
function titleCase(words: string): string {
	return words.split(" ").map(capitalize).join(" ");
}

// Human-readable label for what triggers `node`'s own evolution (e.g. "Lv.
// 16", "Thunder Stone", "Trade (Metal Coat)") — used as the method line on
// EvolutionChain's card for this node. Priority-ordered: the base label
// checks minLevel > item > minHappiness > minBeauty > knownMove >
// partySpecies > location > trigger (excluding level-up, which needs no
// label of its own), first match wins. relativePhysicalStats, gender, and
// timeOfDay are independent suffixes layered on top of whichever base label
// (if any) matched. trigger==="trade" && heldItem, and trigger==="trade" &&
// tradeSpecies, are hard overrides — they replace the base label entirely
// rather than layering, since "Trade (item)"/"Trade (for X)" is a more
// complete description than whatever base branch also happened to match
// (e.g. a trade evolution can carry a minHappiness value on some species
// without happiness actually being the real requirement). heldItem and
// tradeSpecies are mutually exclusive in practice (Gen 5's Karrablast/Shelmet
// pair is trade_species-only, no held item).
export function describeEvolutionRequirement(node: EvolutionNode): string {
	let base = "";
	if (node.minLevel) base = `Lv. ${node.minLevel}`;
	else if (node.item) base = itemText(node.item);
	else if (node.minHappiness) base = "Friendship";
	else if (node.minAffection) base = "Affection";
	else if (node.minBeauty) base = "Beauty";
	else if (node.knownMove) base = `Knows ${moveText(node.knownMove)}`;
	else if (node.partySpecies) base = `${node.partySpecies.replace(/-/g, " ")} in party`;
	else if (node.location) base = node.location.replace(/-/g, " ");
	// Gen 8+: Runerigus's take-damage trigger carries its own threshold
	// (min_damage_taken), worth showing over the generic trigger-name
	// fallback below ("Take damage" alone doesn't say how much).
	else if (node.minDamageTaken) base = `Take ${node.minDamageTaken}+ dmg`;
	// Hisuian Qwilfish -> Overqwil: use a specific move a set number of times
	// (Barb Barrage x20), worth showing over the generic trigger-name fallback
	// below ("strong style move" alone doesn't say which move or how many).
	else if (node.usedMove && node.minMoveCount) {
		base = `${moveText(node.usedMove)} x${node.minMoveCount}`;
	}
	// Gen 9: Pawmot/Rabsca/Brambleghast's only condition (level-up trigger, no
	// level/item/happiness of its own) — worth showing over the generic
	// trigger-name fallback below, same reasoning as minDamageTaken/usedMove.
	else if (node.minSteps) base = `Walk ${node.minSteps} steps`;
	// Gen 9: two new named triggers with no other condition attached (neither
	// carries a level/item), so the generic trigger.replace(/-/g, " ") fallback
	// below would otherwise show an awkward literal ("three defeated bisharp",
	// "gimmighoul coins") — same "worth a real label" treatment as every other
	// hard-to-read trigger name already gets above.
	else if (node.trigger === "three-defeated-bisharp") base = "Defeat 3 Bisharp";
	else if (node.trigger === "gimmighoul-coins") base = "Full Coin Hoard";
	else if (node.trigger && node.trigger !== "level-up") base = node.trigger.replace(/-/g, " ");

	if (node.relativePhysicalStats === 1) base = base ? `${base} (Atk > Def)` : "Atk > Def";
	else if (node.relativePhysicalStats === -1) base = base ? `${base} (Def > Atk)` : "Def > Atk";
	else if (node.relativePhysicalStats === 0) base = base ? `${base} (Atk = Def)` : "Atk = Def";

	// Sylveon: a Fairy-type move, alongside its friendship. Pancham: a
	// Dark-type Pokemon in the party, alongside its level.
	if (node.knownMoveType) {
		const type = capitalize(node.knownMoveType);
		base = base ? `${base} (${type} move)` : `Knows ${type} move`;
	}
	if (node.partyType) {
		const type = capitalize(node.partyType);
		base = base ? `${base} (${type} type in party)` : `${type} type in party`;
	}

	// Toxtricity: Amped and Low Key are the same level, split by nature. The
	// card's own label (labelSiblingVarieties) names the side.
	if (node.allowedNatures.length > 0) {
		const side = node.formLabel ? `${titleCase(node.formLabel)} nature` : "Certain natures";
		base = base ? `${base} (${side})` : side;
	}
	// Silcoon/Cascoon (50%), Maushold Family of Three (1%): a hidden roll
	// decides, so the same level reads as a chance.
	if (node.chancePercent !== null) {
		const chance = `${node.chancePercent}% chance`;
		base = base ? `${base} (${chance})` : chance;
	}

	if (node.needsOverworldRain) base = base ? `${base} (Rain)` : "Rain";
	if (node.turnUpsideDown) base = base ? `${base} (Upside-down)` : "Upside-down";
	if (node.needsMultiplayer) base = base ? `${base} (Multiplayer)` : "Multiplayer";

	if (node.trigger === "trade" && node.heldItem) {
		base = `Trade (${itemText(node.heldItem)})`;
	} else if (node.trigger === "trade" && node.tradeSpecies) {
		base = `Trade (for ${node.tradeSpecies.replace(/-/g, " ")})`;
	}

	if (node.gender === 1) base = base ? `${base} (Female)` : "Female";
	else if (node.gender === 2) base = base ? `${base} (Male)` : "Male";

	// Gen 8+: an evolution that only happens "in Galar" (e.g. Mime Jr. ->
	// Galarian Mr. Mime) regardless of the parent's own variety — distinct
	// from formLabel, which describes THIS node's own variety, not where its
	// evolution happened.
	if (node.region) {
		const regionLabel = capitalize(node.region);
		base = base ? `${base} (in ${regionLabel})` : `In ${regionLabel}`;
	}

	if (!node.timeOfDay) return base;
	const timeLabel = capitalize(node.timeOfDay);
	return base ? `${base} (${timeLabel})` : timeLabel;
}
