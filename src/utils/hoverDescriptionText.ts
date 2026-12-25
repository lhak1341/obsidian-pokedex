import { formatPokedollarSigns } from "./pokedollar";

// The one mapping from a description to the popover body, shared by the table's
// held-item popover, the detail page's ability and held-item popovers and the
// Team pickers. An empty description counts as missing, and every description
// gets the Pokédollar rewrite (ability text never mentions the currency, so it
// is a no-op there).
export function describeForHover(text: string | null): string {
	return text ? formatPokedollarSigns(text) : "No description available.";
}
