import type { PortraitRender } from "../data/imageSet";
import type { LargeImages, PokedexRepository } from "../data/PokedexRepository";

// The open Pokémon's large images: the one part of a detail screen that isn't
// in the Data pack (PokedexRepository.getEntry has the rest, at once). There is
// no failure to report: an image that can't load arrives as null, and the
// portrait falls back (utils/portrait.ts).
//
// One instance is reused across id changes — clicking a row, or an
// evolution-chain partner, doesn't remount DetailScreen, it just changes the
// `id` prop — so only the newest request's answer is kept: a load for another
// Pokémon, or a Sprite style switch (`setRender`), drops whatever was still in
// flight. The render is an argument, never held on the repository, so an answer
// in the old one can't land here.
export class DetailLoadState {
	// Null until a Pokémon's first answer lands.
	images: LargeImages | null = null;
	private id: number | null = null;
	private render: PortraitRender | null = null;
	private request = 0;

	constructor(private repository: Pick<PokedexRepository, "getLargeImages">) {}

	// Opens a Pokémon: the last one's images go before anything is drawn.
	load(id: number, render: PortraitRender, onUpdate?: () => void): Promise<void> {
		this.id = id;
		this.images = null;
		return this.ask(id, render, onUpdate);
	}

	// A Sprite style switch: the images shown stay until the new ones land. Asks
	// nothing for the render it already has.
	async setRender(render: PortraitRender, onUpdate?: () => void): Promise<void> {
		if (this.id !== null && render !== this.render) await this.ask(this.id, render, onUpdate);
	}

	// The screen closed: an answer still in flight is dropped.
	cancel(): void {
		this.request++;
	}

	private async ask(id: number, render: PortraitRender, onUpdate?: () => void): Promise<void> {
		this.render = render;
		const request = ++this.request;
		const images = await this.repository.getLargeImages(id, render);
		if (request !== this.request) return;
		this.images = images;
		onUpdate?.();
	}
}
