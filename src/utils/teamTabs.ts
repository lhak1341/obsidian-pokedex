// The tabs under an open Team (CONTEXT.md "Team analysis"). Wide, the member
// cards and headlines stay above them, so a changed move is seen to change the
// analysis; a phone has no room for that, so the team is a tab of its own and
// holds the suggestions too.
export type TeamTab = "team" | "defence" | "offence" | "balance" | "suggestions";

export interface TeamTabSpec {
	key: TeamTab;
	label: string;
}

const DEFENCE: TeamTabSpec = { key: "defence", label: "Defence" };
const OFFENCE: TeamTabSpec = { key: "offence", label: "Offence" };
const BALANCE: TeamTabSpec = { key: "balance", label: "Balance" };

const PHONE_TABS: readonly TeamTabSpec[] = [{ key: "team", label: "Team" }, DEFENCE, OFFENCE, BALANCE];
const WIDE_TABS: readonly TeamTabSpec[] = [DEFENCE, OFFENCE, BALANCE, { key: "suggestions", label: "Suggestions" }];

export function teamTabs(phone: boolean): readonly TeamTabSpec[] {
	return phone ? PHONE_TABS : WIDE_TABS;
}

// The tab shown for the one last picked: itself where this width has it, else
// the first (as shownDetailTab). The pick is untouched, so resizing back
// shows it again.
export function shownTeamTab(selected: TeamTab, phone: boolean): TeamTab {
	const tabs = teamTabs(phone);
	return tabs.some((tab) => tab.key === selected) ? selected : tabs[0].key;
}
