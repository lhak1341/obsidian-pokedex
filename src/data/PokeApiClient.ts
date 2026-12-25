import { requestUrl } from "obsidian";
import { Semaphore } from "../utils/concurrency";
import { withRetry } from "../utils/retry";

export class HttpError extends Error {
	constructor(public status: number, url: string) {
		super(`PokeAPI request failed (${status}): ${url}`);
	}
}

// Caps how many image requests are in flight at once. Enforced at the actual
// HTTP call site rather than by each caller, since a cache hit never reaches
// this class.
const NETWORK_CONCURRENCY = 10;

// Downloads PokeAPI's images, the plugin's only requests: Pokémon data comes
// from the Data pack. Uses Obsidian's requestUrl instead of fetch so requests
// aren't subject to the page's CORS/CSP restrictions. Every call is wrapped in
// exponential-backoff retry so one dropped connection doesn't immediately count
// as a failure (a real 404, which will never succeed, is not retried).
export class PokeApiClient {
	// Newest first, so a fast scroll loads the rows on screen before the ones it
	// passed.
	private imageQueue = new Semaphore(NETWORK_CONCURRENCY);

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
