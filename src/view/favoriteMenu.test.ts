import { describe, expect, it, vi } from "vitest";
import { MENU_PRESS } from "../utils/pressHold";
import { mouse, pointer } from "./__fixtures__/fakeEvents";
import { createFakePressWatch } from "./__fixtures__/fakePressWatch";
import { labelTeams, readTeamNote, type TeamNote } from "../utils/teamNote";
import { createFavoriteMenu, type FavoriteMenuDeps, type OpenMenu, pokemonMenuItems, teamMenuItems } from "./favoriteMenu";

// The binding's wiring only: the press rules themselves are pressHold.test.ts.
function setup() {
	const fake = createFakePressWatch();
	const openMenu = vi.fn<OpenMenu>();
	const deps = { isFavorite: () => false, onToggle: () => {} };
	const menu = createFavoriteMenu(deps, { watch: fake.watch, openMenu });
	return { fake, openMenu, menu, deps, row: menu.target(7) };
}

describe("favourites menu binding", () => {
	it("opens at the press point on a hold, and stops the watch there", () => {
		const { fake, openMenu, row, deps } = setup();
		row.onpointerdown(pointer(0, { x: 40, y: 60 }));
		expect(fake.holdMs()).toBe(MENU_PRESS.holdMs);
		fake.fireTimer(MENU_PRESS.holdMs);
		expect(openMenu).toHaveBeenCalledWith(7, { at: "press", x: 40, y: 60, doc: fake.doc }, deps);
		expect(fake.isLive()).toBe(false);
	});

	it("starts no watch for a mouse press", () => {
		const { fake, row } = setup();
		row.onpointerdown(pointer(0, { pointerType: "mouse" }));
		expect(fake.isLive()).toBe(false);
	});

	it("opens at the event on a contextmenu mid-press, and swallows the lift's tap", () => {
		const { fake, openMenu, row, deps } = setup();
		row.onpointerdown(pointer(0));
		const ctx = mouse();
		row.oncontextmenu(ctx.e);
		expect(openMenu).toHaveBeenCalledWith(7, { at: "event", e: ctx.e }, deps);
		expect(ctx.stop).not.toHaveBeenCalled();
		// It counted as the hold, so the timer can't open the menu again.
		expect(fake.isLive()).toBe(false);
		row.onpointerup();
		const tap = mouse();
		row.onclickcapture(tap.e);
		expect([tap.prevent.mock.calls.length, tap.stop.mock.calls.length]).toEqual([1, 1]);
		const next = mouse();
		row.onclickcapture(next.e);
		expect(next.stop).not.toHaveBeenCalled();
		expect(openMenu).toHaveBeenCalledTimes(1);
	});

	it("prevents the browser's menu on every contextmenu, and swallows the one after a hold", () => {
		const { fake, openMenu, row } = setup();
		const rightClick = mouse();
		row.oncontextmenu(rightClick.e);
		expect(rightClick.prevent).toHaveBeenCalled();
		expect(openMenu).toHaveBeenCalledTimes(1);

		row.onpointerdown(pointer(1000));
		fake.fireTimer(1000 + MENU_PRESS.holdMs);
		const sameGesture = mouse();
		row.oncontextmenu(sameGesture.e);
		expect([sameGesture.prevent.mock.calls.length, sameGesture.stop.mock.calls.length]).toEqual([1, 1]);
		expect(openMenu).toHaveBeenCalledTimes(2);
	});

	it("opens nothing when destroyed mid-press", () => {
		const { fake, openMenu, menu, row } = setup();
		row.onpointerdown(pointer(0));
		menu.destroy();
		fake.fireTimer(MENU_PRESS.holdMs);
		expect(openMenu).not.toHaveBeenCalled();
	});
});

function team(path: string, generation = 1): TeamNote {
	const basename = path.split("/").pop()?.replace(/\.md$/, "") ?? path;
	const folder = path.includes("/") ? path.split("/").slice(-2, -1)[0] : "";
	const read = readTeamNote({ path, basename, folder }, { pokedex: "team", generation, members: [] });
	if (!read) throw new Error("not a team");
	return read;
}

// The Team items (CONTEXT.md "Team"), read through what the injected opener
// is handed, as the real menu reads them.
describe("pokemon menu items", () => {
	function openWith(deps: FavoriteMenuDeps) {
		const fake = createFakePressWatch();
		const openMenu = vi.fn<OpenMenu>();
		createFavoriteMenu(deps, { watch: fake.watch, openMenu }).target(7).onpointerdown(pointer(0));
		fake.fireTimer(MENU_PRESS.holdMs);
		const [id, , handed] = openMenu.mock.calls[0];
		const groups = pokemonMenuItems(id, handed);
		return { groups, titles: groups.map((group) => group.map((item) => item.title)) };
	}

	it("is the favourite item alone when nothing adds more", () => {
		expect(openWith({ isFavorite: () => true, onToggle: () => {} }).titles).toEqual([["Remove from favorites"]]);
	});

	it("adds an item per team, by its label, then New team with the Pokémon, below the favourite item", () => {
		const teams = labelTeams([team("Teams/Sun.md"), team("Teams/Rain.md"), team("Old/Rain.md")]);
		const { titles } = openWith({
			isFavorite: () => false,
			onToggle: () => {},
			moreItems: () => teamMenuItems(teams, "Pikachu", { onAdd: () => {}, onNewTeam: () => {} }),
		});
		expect(titles).toEqual([
			["Add to favorites"],
			["Add to Rain · Old", "Add to Rain · Teams", "Add to Sun", "New team with Pikachu"],
		]);
	});

	it("offers New team with the Pokémon when there are no teams yet", () => {
		const { titles } = openWith({
			isFavorite: () => false,
			onToggle: () => {},
			moreItems: () => teamMenuItems([], "Pikachu", { onAdd: () => {}, onNewTeam: () => {} }),
		});
		expect(titles[1]).toEqual(["New team with Pikachu"]);
	});

	it("adds to the chosen team by its path, and stars nothing", () => {
		const onAdd = vi.fn<(path: string, label: string) => void>();
		const onNewTeam = vi.fn();
		const onToggle = vi.fn();
		const teams = labelTeams([team("Teams/Rain.md"), team("Teams/Sun.md")]);
		const { groups } = openWith({
			isFavorite: () => false,
			onToggle,
			moreItems: () => teamMenuItems(teams, "Pikachu", { onAdd, onNewTeam }),
		});
		groups[1][1].onClick();
		expect(onAdd.mock.calls).toEqual([["Teams/Sun.md", "Sun"]]);
		groups[1][2].onClick();
		expect(onNewTeam).toHaveBeenCalledTimes(1);
		expect(onToggle).not.toHaveBeenCalled();
	});

	it("reads the team items when the menu opens, so a team made since shows", () => {
		let teams = labelTeams([team("Teams/Rain.md")]);
		const deps: FavoriteMenuDeps = {
			isFavorite: () => false,
			onToggle: () => {},
			moreItems: () => teamMenuItems(teams, "Pikachu", { onAdd: () => {}, onNewTeam: () => {} }),
		};
		const before = openWith(deps).titles[1].length;
		teams = labelTeams([team("Teams/Rain.md"), team("Teams/New team.md")]);
		expect([before, openWith(deps).titles[1].length]).toEqual([2, 3]);
	});
});
