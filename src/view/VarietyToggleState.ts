import type { PortraitRender } from "../data/imageSet";
import type { PokedexRepository } from "../data/PokedexRepository";
import type { GigantamaxForm, MegaForm, PortraitImageSource } from "../data/types";

export type VarietyForm = Pick<MegaForm | GigantamaxForm, "key" | "id">;

export interface VarietyToggleSnapshot {
	activeKey: string | null;
	images: PortraitImageSource | null;
}

// Which Mega or Gigantamax form (if any) DetailScreen shows, and that form's
// images. One at a time, as in the games: selecting one leaves the other. The
// form's stats, typing and abilities are already in the entry, so selecting
// can't fail; its images arrive on their own, each null if it can't load.
//
// Plain, non-reactive class (same shape as DetailLoadState): DetailScreen
// mirrors it into its own $state after every onUpdate.
export class VarietyToggleState {
	private active: VarietyForm | null = null;
	// Null until the selected form's images land, or fail (each to null): the
	// portrait stays the base Pokémon's until one lands (portraitSourceOf). Never kept for a later select: the large ones are
	// blob URLs the repository's LRU may have revoked since, and it answers a
	// repeat from memory.
	private images: PortraitImageSource | null = null;
	// Only the newest request's answer is kept.
	private request = 0;

	constructor(private repository: Pick<PokedexRepository, "getFormImages">) {}

	snapshot(): VarietyToggleSnapshot {
		return { activeKey: this.active?.key ?? null, images: this.images };
	}

	// null goes back to the base Pokémon.
	select(form: VarietyForm | null, render: PortraitRender, onUpdate?: () => void): void {
		this.active = form;
		this.images = null;
		this.request++;
		onUpdate?.();
		if (form) this.ask(form, render, onUpdate);
	}

	// A Sprite style switch: the selected form's images are asked for in the new
	// render, and the ones shown stay until those land.
	reselect(render: PortraitRender, onUpdate?: () => void): void {
		if (this.active) this.ask(this.active, render, onUpdate);
	}

	// Another Pokémon opened, which must not start on the last one's form.
	resetSelection(): void {
		this.active = null;
		this.images = null;
		this.request++;
	}

	private ask(form: VarietyForm, render: PortraitRender, onUpdate?: () => void): void {
		const request = ++this.request;
		void this.repository.getFormImages(form, render).then((images) => {
			if (request !== this.request) return;
			this.images = images;
			onUpdate?.();
		});
	}
}
