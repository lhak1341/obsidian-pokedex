// Caps how many `fn` calls run at once *globally*: one instance shared across
// every call site (PokeApiClient's image requests) enforces its cap however
// many callers feed it. A freed slot goes to the newest waiting call, since the
// latest ask matters most (the sprites of the rows on screen, over the ones
// scrolled past).
export class Semaphore {
	private queue: { start: () => void; key?: string }[] = [];
	private active = 0;

	constructor(private limit: number) {}

	// `key` names the call for `renew`.
	async run<T>(fn: () => Promise<T>, key?: string): Promise<T> {
		if (this.active >= this.limit) {
			await new Promise<void>((start) => this.queue.push({ start, key }));
		}
		this.active++;
		try {
			return await fn();
		} finally {
			this.active--;
			this.queue.pop()?.start();
		}
	}

	// Makes a call still waiting under `key` the newest one, as if it had just
	// been asked for. Does nothing once the call has started.
	renew(key: string): void {
		const waiting = this.queue.filter((call) => call.key === key);
		if (waiting.length === 0) return;
		this.queue = [...this.queue.filter((call) => call.key !== key), ...waiting];
	}
}
