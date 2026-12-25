import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixturePack, MemoryCacheStore, RecordingObjectUrls } from "./__fixtures__/fakes";
import { PokeApiClient } from "./PokeApiClient";
import { PokedexRepository } from "./PokedexRepository";

// requestUrl, held: each request is logged as it goes out and answers when
// the test releases it.
const http = vi.hoisted(() => ({ sent: [] as string[], release: [] as (() => void)[] }));
vi.mock("obsidian", () => ({
	requestUrl: ({ url }: { url: string }) =>
		new Promise((resolve) => {
			http.sent.push(url);
			http.release.push(() => resolve({ status: 200, arrayBuffer: new ArrayBuffer(1) }));
		}),
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Answers the oldest unanswered request, then lets the next one go out.
async function answerOne(): Promise<void> {
	http.release.shift()?.();
	await settle();
}

const image = (n: number) => `https://images.test/${n}.png`;
const oneTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("PokeApiClient request queue", () => {
	beforeEach(() => {
		http.sent.length = 0;
		http.release.length = 0;
	});

	it("sends the newest waiting image request first, ten at a time", async () => {
		const client = new PokeApiClient();
		for (const n of oneTo(13)) void client.fetchImageBinary(image(n));
		await settle();
		expect(http.sent).toEqual(oneTo(10).map(image));

		for (let i = 0; i < 3; i++) await answerOne();

		expect(http.sent.slice(10)).toEqual([13, 12, 11].map(image));
	});

	// A row scrolled past while its image waits, then scrolled back to. Through
	// the repository, which shares one download between both asks. Sprites
	// take the same path (holdImage).
	it("moves a waiting image to the front when it is asked for again, and downloads it once", async () => {
		const repository = new PokedexRepository(new PokeApiClient(), new MemoryCacheStore(), fixturePack(), { objectUrls: new RecordingObjectUrls() });
		const names = () => http.sent.map((url) => url.replace(/^.*\/|\.png$/g, ""));
		for (const n of oneTo(13)) void repository.getItemImage(`item-${n}`);
		await settle();
		expect(names()).toEqual(oneTo(10).map((n) => `item-${n}`));

		void repository.getItemImage("item-11");
		for (let i = 0; i < 4; i++) await answerOne();

		expect(names().slice(10)).toEqual(["item-11", "item-13", "item-12"]);
	});
});
