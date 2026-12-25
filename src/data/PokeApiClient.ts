import { requestUrl } from "obsidian";
import { Semaphore } from "../utils/concurrency";
import { withRetry } from "../utils/retry";
import { POKEAPI_BASE } from "./constants";
import type { RawAbility, RawEvolutionChain, RawItem, RawMove, RawPokemon, RawPokemonForm, RawSpecies } from "./types";

export class HttpError extends Error {
	constructor(public status: number, url: string) {
		super(`PokeAPI request failed (${status}): ${url}`);
	}
}

// Caps how many live requests of each kind (JSON, images) are in flight at
// once, so at most twice this in all. Enforced at the actual HTTP call site
// rather than by whatever concurrency each caller's own id-fetch loop happens
// to run at, since a cache hit never reaches this class.
const NETWORK_CONCURRENCY = 10;

// Thin wrapper around PokeAPI. Uses Obsidian's requestUrl instead of fetch so
// requests aren't subject to the page's CORS/CSP restrictions. Every call is
// wrapped in exponential-backoff retry so one dropped connection doesn't
// immediately count as a failure (a real 404, which will never succeed, is not
// retried).
export class PokeApiClient {
	// JSON goes out in the order asked. Images have a queue of their own, newest
	// first, so a fast scroll loads the rows on screen before the ones it passed. The two never wait on
	// each other: they are different hosts (images come from
	// raw.githubusercontent.com).
	private jsonQueue = new Semaphore(NETWORK_CONCURRENCY, "oldest");
	private imageQueue = new Semaphore(NETWORK_CONCURRENCY, "newest");

	private async getJson<T>(url: string): Promise<T> {
		return this.jsonQueue.run(() =>
			withRetry(async () => {
				const response = await requestUrl({ url, method: "GET", throw: false });
				if (response.status < 200 || response.status >= 300) {
					throw new HttpError(response.status, url);
				}
				return response.json as T;
			}),
		);
	}

	async fetchPokemon(idOrName: number | string): Promise<RawPokemon> {
		return this.getJson<RawPokemon>(`${POKEAPI_BASE}/pokemon/${idOrName}`);
	}

	async fetchSpecies(idOrName: number | string): Promise<RawSpecies> {
		return this.getJson<RawSpecies>(`${POKEAPI_BASE}/pokemon-species/${idOrName}`);
	}

	async fetchPokemonForm(name: string): Promise<RawPokemonForm> {
		return this.getJson<RawPokemonForm>(`${POKEAPI_BASE}/pokemon-form/${name}`);
	}

	async fetchEvolutionChain(url: string): Promise<RawEvolutionChain> {
		return this.getJson<RawEvolutionChain>(url);
	}

	async fetchAbility(name: string): Promise<RawAbility> {
		return this.getJson<RawAbility>(`${POKEAPI_BASE}/ability/${name}`);
	}

	async fetchItem(name: string): Promise<RawItem> {
		return this.getJson<RawItem>(`${POKEAPI_BASE}/item/${name}`);
	}

	async fetchMove(name: string): Promise<RawMove> {
		return this.getJson<RawMove>(`${POKEAPI_BASE}/move/${name}`);
	}

	async fetchImageBinary(url: string): Promise<ArrayBuffer> {
		return this.imageQueue.run(() =>
			withRetry(async () => {
				const response = await requestUrl({ url, method: "GET", throw: false });
				if (response.status < 200 || response.status >= 300) {
					throw new HttpError(response.status, url);
				}
				return response.arrayBuffer;
			}),
			url,
		);
	}

	// An image asked for again while its download still waits: it goes out next,
	// as the newest request. For a caller that shares one download between asks
	// (PokedexRepository.holdImage) and so doesn't fetch again.
	renewImageRequest(url: string): void {
		this.imageQueue.renew(url);
	}
}
