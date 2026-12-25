import { describe, expect, it, vi } from "vitest";
import { FakePokeApiClient, fixturePack, MemoryCacheStore, RecordingObjectUrls } from "./__fixtures__/fakes";
import { makePackRow } from "./__fixtures__/rows";
import { imagePath, type ImageSuffix, itemImagePath } from "./cachePaths";
import { imageUrl } from "./imageSet";
import type { PackChain, PackForms } from "./packParts";
import { type LargeImages, PokedexRepository } from "./PokedexRepository";
import type { MegaForm } from "./types";

function makeRepository(imageBudgetBytes?: number, pack = fixturePack()) {
	const client = new FakePokeApiClient();
	const cache = new MemoryCacheStore();
	const objectUrls = new RecordingObjectUrls();
	return { client, cache, objectUrls, repository: new PokedexRepository(client, cache, pack, { objectUrls, imageBudgetBytes }) };
}

const MEGA_VENUSAUR: MegaForm = {
	key: "venusaur-mega",
	label: "Mega",
	id: 10033,
	typesAllGens: { current: ["grass", "poison"], past: [] },
	abilitiesAllGens: { current: [{ slot: 1, name: "thick-fat", isHidden: false }], past: [] },
	statsAllGens: { current: { hp: 80, attack: 100, defense: 123, specialAttack: 122, specialDefense: 120, speed: 80 }, past: [] },
};

// Each id's sprite as a screen drawing it asks for it.
function spritesOf(repository: PokedexRepository, ids: number[]): Promise<string[]> {
	return Promise.all(ids.map((id) => repository.getSprite(id)));
}

async function blobBytes(blob: Blob | undefined): Promise<Uint8Array | null> {
	return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

// Browse rows come from the Data pack, whole and at once (#102).
describe("table rows", () => {
	const pack = () =>
		fixturePack({
			rows: [
				makePackRow({ id: 19, name: "rattata", pokemonName: "rattata" }),
				makePackRow({ id: 10091, dexNumber: 19, name: "rattata", pokemonName: "rattata-alola", formLabel: "Alolan", generationId: 7 }),
				makePackRow({ id: 124, name: "jynx", pokemonName: "jynx" }),
			],
			encounters: [
				["rattata", 3, "kanto", ["kanto-route-1-area", ["pallet-town-area", "gift"]]],
				["jynx", 3, "kanto", [["cerulean-city-area", "trade", "poliwhirl"]]],
				["rattata", 4, null, ["great-marsh-area"]],
			],
		});

	it("are the pack's, in its order, with no request and nothing stored", () => {
		const client = new FakePokeApiClient();
		const cache = new MemoryCacheStore();
		const write = vi.spyOn(cache, "writeBinary");

		const rows = new PokedexRepository(client, cache, pack()).getTableRows();

		expect(rows.map((r) => [r.id, r.dexNumber, r.formLabel, r.generationId])).toEqual([[19, 19, null, 1], [10091, 19, "Alolan", 7], [124, 124, null, 1]]);
		for (const call of [client.fetchImageBinary, write]) expect(call).not.toHaveBeenCalled();
	});

	it("carry their own capture places, by generation and region", () => {
		const [rattata, alolan, jynx] = new PokedexRepository(new FakePokeApiClient(), new MemoryCacheStore(), pack()).getTableRows();

		expect(rattata.encounterLocationsAllGens).toEqual([
			{ name: "kanto-route-1-area", generationId: 3, region: "kanto", method: null, tradeFor: null },
			{ name: "pallet-town-area", generationId: 3, region: "kanto", method: "gift", tradeFor: null },
			{ name: "great-marsh-area", generationId: 4, region: null, method: null, tradeFor: null },
		]);
		expect(alolan.encounterLocationsAllGens).toEqual([]);
		expect(jynx.encounterLocationsAllGens).toEqual([{ name: "cerulean-city-area", generationId: 3, region: "kanto", method: "trade", tradeFor: "poliwhirl" }]);
	});

	it("decode only the rows and encounters, and are the same objects on every ask", () => {
		const source = pack();
		const asked = vi.spyOn(source, "records");
		const repository = new PokedexRepository(new FakePokeApiClient(), new MemoryCacheStore(), source);

		expect(repository.getTableRows()).toBe(repository.getTableRows());
		expect([...new Set(asked.mock.calls.map(([part]) => part))].sort()).toEqual(["encounters", "rows"]);
	});
});

// Rattata's line and its Alolan form's, and Rockruff's, whose Midnight Form has
// a detail screen but no browse row.
describe("detail entries", () => {
	const alolan = { id: 10091, dexNumber: 19, name: "rattata", pokemonName: "rattata-alola", formLabel: "Alolan", generationId: 7 };
	const formsOf = (pokemonName: string, rest: Partial<PackForms> = {}): PackForms => ({
		pokemonName, eggGroups: ["ground"], genderRate: 4, megaForms: [], gigantamaxForms: [], ...rest,
	});
	const chains: PackChain[] = [
		[[19, 20], { id: 19, dexNumber: 19, name: "rattata", children: [{ id: 20, dexNumber: 20, name: "raticate", minLevel: 20, trigger: "level-up" }] }],
		[[10091], { id: 10091, dexNumber: 19, name: "rattata", formLabel: "Alolan" }],
		[
			[744, 10126],
			{ id: 744, dexNumber: 744, name: "rockruff", children: [{ id: 10126, dexNumber: 745, name: "lycanroc", formLabel: "midnight", timeOfDay: "night" }] },
		],
	];
	const pack = () =>
		fixturePack({
			rows: [
				makePackRow({ id: 19, name: "rattata", pokemonName: "rattata", types: ["normal"] }),
				makePackRow({ ...alolan, types: ["dark", "normal"] }),
				makePackRow({ id: 20, name: "raticate", pokemonName: "raticate", typesAllGens: { current: ["normal"], past: [{ throughGen: 5, types: ["ghost"] }] } }),
				makePackRow({ id: 744, name: "rockruff", pokemonName: "rockruff", types: ["rock"] }),
			],
			rowlessForms: [makePackRow({ id: 10126, dexNumber: 745, name: "lycanroc", pokemonName: "lycanroc-midnight", generationId: 7, types: ["rock"] })],
			encounters: [["rattata", 3, "kanto", ["kanto-route-1-area"]]],
			learnsets: [
				["lycanroc-midnight", "sun-moon", { "level-up": ["counter"] }],
				["rattata", "emerald", { "level-up": ["tackle", [7, "hyper-fang"]], machine: ["rest"] }],
				["rattata", "platinum", { "level-up": ["tackle"] }],
				["rattata-alola", "sun-moon", { egg: ["snatch"] }],
			],
			flavorTexts: [["rattata", { firered: "Kanto text." }], ["rattata-alola", { firered: "Kanto text.", "sun-moon": "Alolan text." }]],
			chains,
			forms: [
				formsOf("rattata", { eggGroups: ["ground", "fairy"], genderRate: 1 }),
				formsOf("rattata-alola", { megaForms: [MEGA_VENUSAUR], gigantamaxForms: [{ key: "x-gmax", label: "Gigantamax", id: 10195 }] }),
				formsOf("raticate"),
				formsOf("rockruff"),
				formsOf("lycanroc-midnight", { genderRate: 4 }),
			],
		});

	it("are whole at once, with no request and nothing stored", () => {
		const { cache, client, repository } = makeRepository(undefined, pack());
		const write = vi.spyOn(cache, "writeBinary");

		const entry = repository.getEntry(19);

		expect(entry).toMatchObject({
			id: 19, pokemonName: "rattata", eggGroups: ["ground", "fairy"], genderRate: 1,
			flavorTexts: { firered: "Kanto text." }, megaForms: [], gigantamaxForms: [],
		});
		expect(entry?.encounterLocationsAllGens.map((place) => place.name)).toEqual(["kanto-route-1-area"]);
		for (const call of [client.fetchImageBinary, write]) expect(call).not.toHaveBeenCalled();
	});

	it("carry the learnset of every game, a move with no level at 0", () => {
		const { repository } = makeRepository(undefined, pack());
		const moves = [
			{ name: "tackle", levelLearnedAt: 0, learnMethod: "level-up", versionGroup: "emerald" },
			{ name: "hyper-fang", levelLearnedAt: 7, learnMethod: "level-up", versionGroup: "emerald" },
			{ name: "rest", levelLearnedAt: 0, learnMethod: "machine", versionGroup: "emerald" },
			{ name: "tackle", levelLearnedAt: 0, learnMethod: "level-up", versionGroup: "platinum" },
		];
		expect(repository.getEntry(19)?.moves).toEqual(moves);
		expect(repository.getLearnset(19)).toEqual(moves);
	});

	it("are a regional form's own by its id: texts, moves, chain and forms", () => {
		const entry = makeRepository(undefined, pack()).repository.getEntry(10091);

		expect(entry?.flavorTexts).toEqual({ firered: "Kanto text.", "sun-moon": "Alolan text." });
		expect(entry?.moves.map((move) => move.name)).toEqual(["snatch"]);
		expect([entry?.evolutionChain.id, entry?.evolutionChain.formLabel, entry?.evolutionChain.children]).toEqual([10091, "Alolan", []]);
		expect(entry?.megaForms).toEqual([MEGA_VENUSAUR]);
		expect(entry?.gigantamaxForms.map((form) => form.key)).toEqual(["x-gmax"]);
	});

	it("carry the chain with its empty fields filled in, the same for every member", () => {
		const { repository } = makeRepository(undefined, pack());
		const raticate = repository.getEntry(20)?.evolutionChain.children[0];

		expect(raticate).toMatchObject({ id: 20, minLevel: 20, trigger: "level-up", formLabel: null, item: null, needsMultiplayer: false, allowedNatures: [], children: [] });
		expect(repository.getEntry(19)?.evolutionChain).toEqual(repository.getEvolutionChain(20));
	});

	it("carry every chain member's dated types", () => {
		expect(makeRepository(undefined, pack()).repository.getEntry(19)?.chainMembers).toEqual({
			19: { typesAllGens: { current: ["normal"], past: [] } },
			20: { typesAllGens: { current: ["normal"], past: [{ throughGen: 5, types: ["ghost"] }] } },
		});
	});

	it("are there for a chain member without a row, which stays out of the table", () => {
		const { repository } = makeRepository(undefined, pack());

		expect(repository.getEntry(744)?.chainMembers[10126]).toEqual({ typesAllGens: { current: ["rock"], past: [] } });
		const midnight = repository.getEntry(10126);
		expect(midnight).toMatchObject({ id: 10126, dexNumber: 745, pokemonName: "lycanroc-midnight", genderRate: 4, encounterLocationsAllGens: [] });
		expect(midnight?.moves.map((move) => move.name)).toEqual(["counter"]);
		expect(midnight?.evolutionChain).toEqual(repository.getEntry(744)?.evolutionChain);
		expect(repository.getTableRows().map((row) => row.id)).toEqual([19, 10091, 20, 744]);
		expect([10126, 744, 10091].map((id) => repository.getEntry(id)?.hasRow)).toEqual([false, true, true]);
	});

	it("are null for an id the pack has nothing of", () => {
		const { repository } = makeRepository(undefined, pack());
		expect([repository.getEntry(9999), repository.getLearnset(9999), repository.getEvolutionChain(9999)]).toEqual([null, null, null]);
	});
});

describe("moves, abilities and items", () => {
	const tackle = { name: "tackle", label: "Tackle", type: "normal", category: "physical" as const, power: 40, accuracy: 100, pp: 35, pastValues: [], description: "Charges." };
	const { repository } = makeRepository(undefined, fixturePack({
		moves: [tackle],
		abilities: [{ name: "overgrow", label: "Overgrow", description: "Powers up Grass." }, { name: "as-one", label: "As One", description: null }],
		items: [{ name: "stick", label: "Stick", description: "In the wild.", holdable: { generation: 2, category: "species-specific", effect: "On a team." } }],
	}));

	it("gives a move's details by its name, and throws for one the pack lacks", () => {
		expect(repository.getMoveDetails("tackle")).toMatchObject({ type: "normal", power: 40, description: "Charges." });
		expect(() => repository.getMoveDetails("tackel")).toThrow("tackel");
	});

	it("gives an ability's and a wild item's own description, null where there is none", () => {
		expect(["overgrow", "as-one", "no-such"].map((name) => repository.getAbilityDescription(name))).toEqual(["Powers up Grass.", null, null]);
		expect(["stick", "no-such"].map((name) => repository.getItemDescription(name))).toEqual(["In the wild.", null]);
	});
});

describe("large and form images", () => {
	const fetched = (client: FakePokeApiClient) => client.fetchImageBinary.mock.calls.map(([url]) => url).sort();

	it("loads and stores only the chosen render of a Pokémon, by its id", async () => {
		const { cache, client, repository } = makeRepository();

		const images = await repository.getLargeImages(6, "home");

		expect(repository.imagePathOf(images.artworkDataUri ?? "")).toBe("images/6-home.png");
		expect(repository.imagePathOf(images.shinyArtworkDataUri ?? "")).toBe("images/6-shiny-home.png");
		expect(fetched(client)).toEqual([imageUrl(6, "home"), imageUrl(6, "shiny"), imageUrl(6, "shiny-home")].sort());
		expect((await cache.listFilesIn("images")).sort()).toEqual(["images/6-home.png", "images/6-shiny-home.png", "images/6-shiny.png"]);
	});

	it("loads a form's images from its id, sprite included, and stores them under its name", async () => {
		const { cache, client, repository } = makeRepository();

		const images = await repository.getFormImages(MEGA_VENUSAUR, "official-artwork");

		expect(Object.values(images).every((url) => url !== null)).toBe(true);
		expect(fetched(client)).toEqual([
			"https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/10033.png",
			"https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10033.png",
			"https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/10033.png",
			"https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/shiny/10033.png",
		]);
		expect(await cache.exists("images/venusaur-mega-artwork.png")).toBe(true);
	});

	it("never asks for an image the pack says PokeAPI lacks, and takes another's URL where it names one", async () => {
		const { client, repository } = makeRepository(undefined, fixturePack({
			imageExceptions: { "images/venusaur-mega-shiny-artwork.png": null, "images/venusaur-mega-artwork.png": "https://elsewhere/a.png" },
		}));

		const images = await repository.getFormImages(MEGA_VENUSAUR, "official-artwork");

		expect(images.shinyArtworkDataUri).toBeNull();
		expect(images.artworkDataUri).not.toBeNull();
		expect(fetched(client)).toEqual(["https://elsewhere/a.png", imageUrl(10033, "sprite"), imageUrl(10033, "shiny")].sort());
	});

	it("hands over the rest when one image fails, and asks for that one again next time", async () => {
		const { client, repository } = makeRepository();
		const fetchImage = client.fetchImageBinary.getMockImplementation()!;
		client.fetchImageBinary.mockImplementation(async (url) => {
			if (url === imageUrl(2, "artwork")) throw new Error("offline");
			return fetchImage(url);
		});
		const images = await repository.getLargeImages(2, "official-artwork");
		expect([images.artworkDataUri, images.shinyDataUri !== null, images.shinyArtworkDataUri !== null]).toEqual([null, true, true]);

		client.fetchImageBinary.mockImplementation(fetchImage);
		expect((await repository.getLargeImages(2, "official-artwork")).artworkDataUri).not.toBeNull();
	});
});

describe("stored images", () => {
	it("serves a cached image's stored bytes as a blob URL, and writes a fetched image's bytes", async () => {
		const { client, cache, objectUrls, repository } = makeRepository();
		await cache.writeBinary("images/1-sprite.png", new Uint8Array([1, 2, 3, 4]).buffer);

		const urls = await spritesOf(repository, [1, 2]);

		// FakePokeApiClient's image is 4 zero bytes; id 1's sprite never hits it.
		const [stored, fetched] = urls.map((url) => objectUrls.live.get(url));
		expect(await blobBytes(stored)).toEqual(new Uint8Array([1, 2, 3, 4]));
		expect(await blobBytes(fetched)).toEqual(new Uint8Array(4));
		expect(stored?.type).toBe("image/png");
		expect(client.fetchImageBinary).toHaveBeenCalledTimes(1);
		const written = await cache.readBinary("images/2-sprite.png");
		expect(written && new Uint8Array(written)).toEqual(new Uint8Array(4));
	});

	// A memory copy a clear left behind would answer every read for the rest of
	// the session, and the store would never be written again.
	it("clearAll empties the store and memory, so every image is asked for again", async () => {
		const { cache, repository } = makeRepository();
		const viewAll = async () => {
			await repository.getSprite(1);
			await repository.getLargeImages(1, "official-artwork");
			await repository.getFormImages(MEGA_VENUSAUR, "official-artwork");
			await repository.getItemImage("oran-berry");
		};
		const stored = async () => [...(await cache.listFilesIn("images")), ...(await cache.listFilesIn("items"))].sort();
		await viewAll();
		const before = await stored();
		expect(before).toHaveLength(9);

		await repository.clearAll();

		expect(await stored()).toEqual([]);
		await viewAll();
		expect(await stored()).toEqual(before);
	});

	// main.ts runs this at every start: versions before the Data pack stored
	// PokeAPI's records beside the images, under .json keys.
	it("removeOldRecords deletes every key that isn't a .png and keeps every image", async () => {
		const { cache, repository } = makeRepository();
		// Built by the templates, so a new extension there fails here.
		const suffixes: ImageSuffix[] = ["sprite", "artwork", "shiny", "shiny-artwork", "home", "shiny-home"];
		const images = [...suffixes.flatMap((suffix) => [imagePath(25, suffix), imagePath("venusaur-mega", suffix)]), itemImagePath("oran-berry")];
		const records = ["pokemon/25.json", "species/25.json", "evolution-chain/10.json", "moves/tackle.json", "png", "images/25-sprite.png.json"];
		for (const key of [...images, ...records]) await cache.writeBinary(key, new ArrayBuffer(4));

		await repository.removeOldRecords();

		expect((await cache.keys()).sort()).toEqual([...images].sort());
	});

	it("removeOldRecords leaves what it couldn't delete to the next start", async () => {
		const { cache, repository } = makeRepository();
		await cache.writeBinary("pokemon/25.json", new ArrayBuffer(4));
		vi.spyOn(cache, "remove").mockRejectedValueOnce(new Error("fake failure deleting"));

		await expect(repository.removeOldRecords()).rejects.toThrow("fake failure deleting");
		expect(await cache.keys()).toEqual(["pokemon/25.json"]);
		await repository.removeOldRecords();

		expect(await cache.keys()).toEqual([]);
	});
});

// Images held in memory are blob URLs. Artwork, shiny and shiny artwork sit in
// an LRU bounded in bytes; sprites stay resident, since table rows keep their
// sprite URL for the whole view mount and a revoked URL never loads again.
// Only budget pressure and dispose revoke; a clear only forgets (ADR-0028).
describe("PokedexRepository image memory", () => {
	// The three budgeted images, no sprite.
	function largeUrls(images: LargeImages): string[] {
		return [images.artworkDataUri, images.shinyDataUri, images.shinyArtworkDataUri].filter((u): u is string => u !== null);
	}

	it("keeps the budgeted images' bytes within the budget, evicting the least recently used first and revoking each URL as it is evicted", async () => {
		const { client, objectUrls, repository } = makeRepository(600);
		client.imageSize = 100;

		const two = largeUrls(await repository.getLargeImages(2, "official-artwork"));
		const three = largeUrls(await repository.getLargeImages(3, "official-artwork"));
		// A mem hit makes id 2's images the most recently used.
		expect(largeUrls(await repository.getLargeImages(2, "official-artwork"))).toEqual(two);
		const logBeforeFour = objectUrls.log.length;
		const four = largeUrls(await repository.getLargeImages(4, "official-artwork"));

		expect(objectUrls.peakLiveBytes).toBeLessThanOrEqual(600);
		expect([...objectUrls.live.keys()].sort()).toEqual([...two, ...four].sort());
		// Revoked while id 4 loaded, not left for a later clear.
		const revokedDuringFour = objectUrls.log.slice(logBeforeFour).filter((e) => e.startsWith("revoke "));
		expect(revokedDuringFour.map((e) => e.slice("revoke ".length)).sort()).toEqual([...three].sort());
	});

	it("serves an evicted image again from the store, under a new URL", async () => {
		const { client, objectUrls, repository } = makeRepository(300);
		client.imageSize = 100;

		const first = await repository.getLargeImages(2, "official-artwork");
		await repository.getLargeImages(3, "official-artwork");
		const again = await repository.getLargeImages(2, "official-artwork");

		expect(client.fetchImageBinary).toHaveBeenCalledTimes(6);
		expect(again.artworkDataUri).not.toBe(first.artworkDataUri);
		expect(objectUrls.live.has(again.artworkDataUri ?? "")).toBe(true);
	});

	it("never evicts a sprite to make room", async () => {
		const { client, objectUrls, repository } = makeRepository(300);
		client.imageSize = 100;
		const sprites = await spritesOf(repository, [1, 2, 3, 4, 5]);

		for (const id of [2, 3, 4]) await repository.getLargeImages(id, "official-artwork");

		for (const url of sprites) expect(objectUrls.live.has(url)).toBe(true);
	});

	// A clear forgets a path but revokes nothing (ADR-0028): a drawn sprite, the
	// hover preview or an open detail screen may still show the URL, and a revoked URL
	// never loads in a new <img>, which a windowed layout makes on every scroll.
	it("clearAll revokes no URL it handed out, and the next read makes a new one", async () => {
		const { client, objectUrls, repository } = makeRepository();
		const sprites = await spritesOf(repository, [1, 2, 3]);
		await repository.getLargeImages(2, "official-artwork");
		const handedOut = [...objectUrls.live.keys()];
		expect(handedOut).toHaveLength(6);
		client.fetchImageBinary.mockClear();

		await repository.clearAll();

		for (const url of handedOut) {
			expect(objectUrls.live.has(url)).toBe(true);
			expect(repository.imagePathOf(url)).toBeNull();
		}
		expect(objectUrls.revoke).not.toHaveBeenCalled();
		const again = await spritesOf(repository, [1, 2, 3]);
		expect(client.fetchImageBinary).toHaveBeenCalled();
		for (const [i, url] of again.entries()) {
			expect(url).not.toBe(sprites[i]);
			expect(repository.imagePathOf(url)).toBe(`images/${i + 1}-sprite.png`);
		}
	});

	it("still revokes a cleared budgeted image once the budget needs its room", async () => {
		const { client, objectUrls, repository } = makeRepository(300);
		client.imageSize = 100;
		const two = largeUrls(await repository.getLargeImages(2, "official-artwork"));
		await repository.clearAll();
		for (const url of two) expect(objectUrls.live.has(url)).toBe(true);

		const three = largeUrls(await repository.getLargeImages(3, "official-artwork"));

		expect(objectUrls.peakLiveBytes).toBeLessThanOrEqual(300);
		expect([...objectUrls.live.keys()].sort()).toEqual([...three].sort());
		for (const url of two) expect(objectUrls.log).toContain(`revoke ${url}`);
	});

	it("dispose revokes every URL it handed out, sprites and cleared ones included", async () => {
		const { objectUrls, repository } = makeRepository();
		await spritesOf(repository, [1, 2, 3]);
		await repository.getLargeImages(2, "official-artwork");
		await repository.clearAll();
		await repository.getSprite(2);
		expect(objectUrls.live.size).toBe(7);

		repository.dispose();

		expect(objectUrls.live.size).toBe(0);
	});

	it("serves a form's images under live URLs after the LRU evicted them", async () => {
		const { client, objectUrls, repository } = makeRepository(300);
		client.imageSize = 100;
		await repository.getFormImages(MEGA_VENUSAUR, "official-artwork");
		await repository.getLargeImages(2, "official-artwork");

		const again = await repository.getFormImages(MEGA_VENUSAUR, "official-artwork");

		for (const url of [again.artworkDataUri, again.shinyDataUri, again.shinyArtworkDataUri]) expect(objectUrls.live.has(url ?? "")).toBe(true);
	});

	// The one exception to "never exceed the budget": the caller is about to
	// show the image, and an untracked URL could never be revoked.
	it("holds a single image larger than the whole budget on its own", async () => {
		const { client, objectUrls, repository } = makeRepository(50);
		client.imageSize = 100;

		const urls = largeUrls(await repository.getLargeImages(2, "official-artwork"));

		expect(urls).toHaveLength(3);
		expect(objectUrls.live.size).toBe(1);
		expect(urls).toContain([...objectUrls.live.keys()][0]);
	});

	it("dispose leaves no URL behind, even for an image load that spanned clearAll and a second load of the same image", async () => {
		const { client, objectUrls, repository } = makeRepository();
		let release = (): void => undefined;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		client.fetchImageBinary.mockImplementation(async () => {
			await gate;
			return new ArrayBuffer(4);
		});

		const first = repository.getLargeImages(2, "official-artwork");
		await vi.waitFor(() => expect(client.fetchImageBinary).toHaveBeenCalledTimes(3));
		await repository.clearAll();
		const second = repository.getLargeImages(2, "official-artwork");
		// Both loads are now fetching the same three images, undeduplicated.
		await vi.waitFor(() => expect(client.fetchImageBinary).toHaveBeenCalledTimes(6));
		release();
		await Promise.all([first, second]);
		repository.dispose();

		expect(objectUrls.live.size).toBe(0);
	});

	it("maps a held URL back to its cache path, and forgets it once evicted", async () => {
		const { client, repository } = makeRepository(300);
		client.imageSize = 100;

		const { artworkDataUri } = await repository.getLargeImages(2, "official-artwork");
		expect(repository.imagePathOf(artworkDataUri ?? "")).toBe("images/2-artwork.png");

		await repository.getLargeImages(3, "official-artwork");
		expect(repository.imagePathOf(artworkDataUri ?? "")).toBeNull();
	});
});

// A sprite by Pokémon id (#94): what the shared sprite component asks for
// when it is drawn, apart from the row.
describe("sprites by id", () => {
	it("fetches a sprite by its Pokémon's id alone and keeps it under that id's image key", async () => {
		const { cache, client, repository } = makeRepository();

		const url = await repository.getSprite(10091);

		expect(client.fetchImageBinary).toHaveBeenCalledWith("https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/10091.png");
		expect(await cache.exists("images/10091-sprite.png")).toBe(true);
		expect(repository.imagePathOf(url)).toBe("images/10091-sprite.png");
	});

	it("reads a stored sprite with no request", async () => {
		const { cache, client } = makeRepository();
		await cache.writeBinary("images/25-sprite.png", new Uint8Array([7, 8]).buffer);
		const objectUrls = new RecordingObjectUrls();
		const fresh = new PokedexRepository(client, cache, fixturePack(), { objectUrls });

		const url = await fresh.getSprite(25);

		expect(await blobBytes(objectUrls.live.get(url))).toEqual(new Uint8Array([7, 8]));
		expect(client.fetchImageBinary).not.toHaveBeenCalled();
	});

	it("hands over a sprite already in memory at once", async () => {
		const { repository } = makeRepository();
		expect(repository.heldSprite(2)).toBeNull();
		const url = await repository.getSprite(2);

		expect(repository.heldSprite(2)).toBe(url);
		expect(await repository.getSprite(2)).toBe(url);
	});

	it("rejects a sprite that can't load, and tries again on the next ask", async () => {
		const { client, repository } = makeRepository();
		client.failImage = true;
		await expect(repository.getSprite(2)).rejects.toThrow("fake failure fetching image");

		client.failImage = false;
		expect(repository.imagePathOf(await repository.getSprite(2))).toBe("images/2-sprite.png");
	});

	it("never evicts a sprite asked for by id to make room", async () => {
		const { client, objectUrls, repository } = makeRepository(300);
		client.imageSize = 100;
		const url = await repository.getSprite(9);

		for (const id of [2, 3, 4]) await repository.getLargeImages(id, "official-artwork");

		expect(objectUrls.live.has(url)).toBe(true);
		expect(repository.heldSprite(9)).toBe(url);
	});

});

// A held item's image (#68): one per item name, shared by every member and
// species, so it is held like a sprite.
describe("item images", () => {
	const scarfUrl = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/choice-scarf.png";

	it("fetches an item's image from its PokeAPI name and keeps it under items/", async () => {
		const { cache, client, repository } = makeRepository();

		const url = await repository.getItemImage("choice-scarf");

		expect(client.fetchImageBinary).toHaveBeenCalledWith(scarfUrl);
		expect(await cache.exists("items/choice-scarf.png")).toBe(true);
		expect(repository.imagePathOf(url)).toBe("items/choice-scarf.png");
	});

	it("reads an item's image from the store before the network", async () => {
		const { cache, client, repository } = makeRepository();
		await repository.getItemImage("choice-scarf");
		client.fetchImageBinary.mockClear();

		const fresh = new PokedexRepository(client, cache, fixturePack(), { objectUrls: new RecordingObjectUrls() });
		const url = await fresh.getItemImage("choice-scarf");

		expect(client.fetchImageBinary).not.toHaveBeenCalled();
		expect(fresh.imagePathOf(url)).toBe("items/choice-scarf.png");
	});

	it("never evicts an item's image to make room", async () => {
		const { client, objectUrls, repository } = makeRepository(300);
		client.imageSize = 100;
		const url = await repository.getItemImage("choice-scarf");

		for (const id of [2, 3, 4]) await repository.getLargeImages(id, "official-artwork");

		expect(objectUrls.live.has(url)).toBe(true);
		expect(repository.imagePathOf(url)).toBe("items/choice-scarf.png");
	});

	it("clearAll forgets an item's image without revoking it, and the next ask fetches it again", async () => {
		const { cache, client, objectUrls, repository } = makeRepository();
		const url = await repository.getItemImage("choice-scarf");
		client.fetchImageBinary.mockClear();

		await repository.clearAll();

		expect(await cache.exists("items/choice-scarf.png")).toBe(false);
		expect(objectUrls.live.has(url)).toBe(true);
		const again = await repository.getItemImage("choice-scarf");
		expect(client.fetchImageBinary).toHaveBeenCalledWith(scarfUrl);
		expect(again).not.toBe(url);
	});

	it("rejects an item's image that can't load, and tries again on the next ask", async () => {
		const { client, repository } = makeRepository();
		client.failImage = true;

		await expect(repository.getItemImage("choice-scarf")).rejects.toThrow();

		client.failImage = false;
		expect(repository.imagePathOf(await repository.getItemImage("choice-scarf"))).toBe("items/choice-scarf.png");
	});
});
