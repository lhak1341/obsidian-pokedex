import { describe, expect, it, vi } from "vitest";
import { FakePokeApiClient, fixturePack, MemoryCacheStore, RecordingObjectUrls } from "../data/__fixtures__/fakes";
import { imageUrl } from "../data/imageSet";
import { PokedexRepository } from "../data/PokedexRepository";
import { VarietyToggleState } from "./VarietyToggleState";

const MEGA_X = { key: "charizard-mega-x", id: 10034 };
const GMAX = { key: "charizard-gmax", id: 10196 };

function makeState(imageBudgetBytes?: number) {
	const client = new FakePokeApiClient();
	const objectUrls = new RecordingObjectUrls();
	const repository = new PokedexRepository(client, new MemoryCacheStore(), fixturePack(), { objectUrls, imageBudgetBytes });
	const toggle = new VarietyToggleState(repository);
	const portrait = () => {
		const { activeKey, images } = toggle.snapshot();
		return [activeKey, images && repository.imagePathOf(images.artworkDataUri ?? "")];
	};
	return { client, objectUrls, repository, toggle, portrait };
}

function tick(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

// Holds the client's answer to the first fetch of `url` until the returned
// release() is called; every other fetch answers at once.
function holdFirstImage(client: FakePokeApiClient, url: string): () => void {
	const fetchImageBinary = client.fetchImageBinary.getMockImplementation()!;
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	let first = true;
	client.fetchImageBinary.mockImplementation(async (requested) => {
		if (requested === url && first) {
			first = false;
			await held;
		}
		return fetchImageBinary(requested);
	});
	return release;
}

describe("VarietyToggleState", () => {
	it("selects a form at once, and its images land after", async () => {
		const { toggle, portrait } = makeState();
		const seen: unknown[] = [];

		toggle.select(MEGA_X, "official-artwork", () => seen.push(portrait()));
		expect(seen).toEqual([["charizard-mega-x", null]]);
		await tick();

		expect(seen).toEqual([["charizard-mega-x", null], ["charizard-mega-x", "images/charizard-mega-x-artwork.png"]]);
	});

	it("selecting a Gigantamax form leaves the Mega form, whose late images are dropped", async () => {
		const { client, toggle, portrait } = makeState();
		const release = holdFirstImage(client, imageUrl(MEGA_X.id, "artwork"));
		toggle.select(MEGA_X, "official-artwork");
		toggle.select(GMAX, "official-artwork");
		await tick();
		expect(portrait()).toEqual(["charizard-gmax", "images/charizard-gmax-artwork.png"]);

		release();
		await tick();

		expect(portrait()).toEqual(["charizard-gmax", "images/charizard-gmax-artwork.png"]);
	});

	it("a new form starts without the last one's images", async () => {
		const { toggle, portrait } = makeState();
		toggle.select(MEGA_X, "official-artwork");
		await tick();

		toggle.select(GMAX, "official-artwork");

		expect(portrait()).toEqual(["charizard-gmax", null]);
	});

	it.each(["select(null)", "resetSelection()"])("%s goes back to the base Pokémon, and drops images still on their way", async (how) => {
		const { client, toggle, portrait } = makeState();
		const release = holdFirstImage(client, imageUrl(MEGA_X.id, "artwork"));
		toggle.select(MEGA_X, "official-artwork");

		if (how === "select(null)") toggle.select(null, "official-artwork");
		else toggle.resetSelection();
		release();
		await tick();

		expect(portrait()).toEqual([null, null]);
	});

	it("stays selected offline, with no images", async () => {
		const { client, toggle } = makeState();
		client.fetchImageBinary.mockRejectedValue(new Error("offline"));

		toggle.select(MEGA_X, "official-artwork");
		await tick();

		const none = { spriteDataUri: null, artworkDataUri: null, shinyDataUri: null, shinyArtworkDataUri: null };
		expect(toggle.snapshot()).toEqual({ activeKey: "charizard-mega-x", images: none });
	});

	// The large images are blob URLs, and a revoked one never loads.
	it("selecting a form again shows live URLs after the image LRU evicted its last ones", async () => {
		const { client, objectUrls, repository, toggle } = makeState(300);
		client.imageSize = 100;
		toggle.select(MEGA_X, "official-artwork");
		await tick();
		const first = toggle.snapshot().images?.artworkDataUri ?? "";
		toggle.select(null, "official-artwork");
		await repository.getLargeImages(2, "official-artwork");
		expect(objectUrls.live.has(first)).toBe(false);

		toggle.select(MEGA_X, "official-artwork");
		await tick();

		expect(objectUrls.live.has(toggle.snapshot().images?.artworkDataUri ?? "")).toBe(true);
	});

	it("reselect() keeps the images shown until the new render's land, and drops an older request", async () => {
		const { client, toggle, portrait } = makeState();
		toggle.select(MEGA_X, "official-artwork");
		await tick();
		const release = holdFirstImage(client, imageUrl(MEGA_X.id, "home"));

		toggle.reselect("home");
		await tick();
		expect(portrait()).toEqual(["charizard-mega-x", "images/charizard-mega-x-artwork.png"]);
		toggle.reselect("official-artwork");
		release();
		await tick();
		expect(portrait()).toEqual(["charizard-mega-x", "images/charizard-mega-x-artwork.png"]);

		toggle.reselect("home");
		await tick();
		expect(portrait()).toEqual(["charizard-mega-x", "images/charizard-mega-x-home.png"]);
	});

	it("reselect() asks nothing with no form selected", async () => {
		const { client, toggle } = makeState();
		const onUpdate = vi.fn();

		toggle.reselect("home", onUpdate);
		await tick();

		expect(client.fetchImageBinary).not.toHaveBeenCalled();
		expect(onUpdate).not.toHaveBeenCalled();
	});
});
