import { describe, expect, it, vi } from "vitest";
import { FakePokeApiClient, fixturePack, MemoryCacheStore } from "../data/__fixtures__/fakes";
import { imageUrl } from "../data/imageSet";
import { PokedexRepository } from "../data/PokedexRepository";
import { DetailLoadState } from "./DetailLoadState";

function makeLoadState() {
	const client = new FakePokeApiClient();
	const repository = new PokedexRepository(client, new MemoryCacheStore(), fixturePack());
	const loadState = new DetailLoadState(repository);
	// The stored image each of the portrait's sources shows.
	const shown = () => loadState.images && Object.values(loadState.images).map((url: string | null) => url && repository.imagePathOf(url));
	return { client, loadState, shown };
}

const ARTWORK = (id: number) => [`images/${id}-artwork.png`, `images/${id}-shiny.png`, `images/${id}-shiny-artwork.png`];
const HOME = (id: number) => [`images/${id}-home.png`, `images/${id}-shiny.png`, `images/${id}-shiny-home.png`];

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

describe("DetailLoadState", () => {
	it("load() brings a Pokémon's large images in the asked render, and says so once", async () => {
		const { loadState, shown } = makeLoadState();
		const onUpdate = vi.fn();
		expect(shown()).toBeNull();

		await loadState.load(1, "home", onUpdate);

		expect(shown()).toEqual(HOME(1));
		expect(onUpdate).toHaveBeenCalledTimes(1);
	});

	it("load() of another Pokémon drops the last one's images at once", async () => {
		const { loadState, shown } = makeLoadState();
		await loadState.load(1, "official-artwork");

		const second = loadState.load(2, "official-artwork");
		expect(shown()).toBeNull();
		await second;

		expect(shown()).toEqual(ARTWORK(2));
	});

	it("a superseded load's late images never land on the next Pokémon", async () => {
		const { client, loadState, shown } = makeLoadState();
		const release = holdFirstImage(client, imageUrl(1, "artwork"));
		const onUpdate = vi.fn();
		const first = loadState.load(1, "official-artwork", onUpdate);
		await loadState.load(2, "official-artwork");

		release();
		await first;

		expect(shown()).toEqual(ARTWORK(2));
		expect(onUpdate).not.toHaveBeenCalled();
	});

	it("setRender() keeps the images shown until the new render's land", async () => {
		const { client, loadState, shown } = makeLoadState();
		await loadState.load(1, "official-artwork");
		const release = holdFirstImage(client, imageUrl(1, "home"));

		const switched = loadState.setRender("home");
		expect(shown()).toEqual(ARTWORK(1));
		release();
		await switched;

		expect(shown()).toEqual(HOME(1));
	});

	it("setRender() asks nothing before a load, or for the render it has", async () => {
		const { client, loadState } = makeLoadState();
		const onUpdate = vi.fn();
		await loadState.setRender("home", onUpdate);
		expect(client.fetchImageBinary).not.toHaveBeenCalled();

		await loadState.load(1, "official-artwork");
		await loadState.setRender("official-artwork", onUpdate);

		expect(onUpdate).not.toHaveBeenCalled();
	});

	it("a switch and back before the first answer ends on the render asked for last", async () => {
		const { client, loadState, shown } = makeLoadState();
		const release = holdFirstImage(client, imageUrl(1, "home"));
		await loadState.load(1, "official-artwork");
		const toHome = loadState.setRender("home");
		await loadState.setRender("official-artwork");

		release();
		await toHome;

		expect(shown()).toEqual(ARTWORK(1));
	});

	it("a switch before the load's own images land drops those", async () => {
		const { client, loadState, shown } = makeLoadState();
		const release = holdFirstImage(client, imageUrl(1, "artwork"));
		const load = loadState.load(1, "official-artwork");
		await loadState.setRender("home");

		release();
		await load;

		expect(shown()).toEqual(HOME(1));
	});

	it("offline, load() settles on no images rather than failing", async () => {
		const { client, loadState, shown } = makeLoadState();
		client.fetchImageBinary.mockRejectedValue(new Error("offline"));

		await loadState.load(1, "official-artwork");

		expect(shown()).toEqual([null, null, null]);
	});

	it("cancel() drops an answer still in flight", async () => {
		const { client, loadState, shown } = makeLoadState();
		const release = holdFirstImage(client, imageUrl(1, "artwork"));
		const onUpdate = vi.fn();
		const load = loadState.load(1, "official-artwork", onUpdate);

		loadState.cancel();
		release();
		await load;

		expect(shown()).toBeNull();
		expect(onUpdate).not.toHaveBeenCalled();
	});
});
