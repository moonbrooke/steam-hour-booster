import { z } from "zod";
import { convertRelativePath } from "./path";

const accountStatsSchema = z.object({
	totalPlayedMs: z.number().nonnegative().default(0),
	sessions: z.number().int().nonnegative().default(0),
	lastPlayedAt: z.number().nullable().default(null),
});

export type AccountStats = z.infer<typeof accountStatsSchema>;

const statsFileSchema = z.record(accountStatsSchema);

const EMPTY: AccountStats = {
	totalPlayedMs: 0,
	sessions: 0,
	lastPlayedAt: null,
};

const emptyStats = (): AccountStats => ({ ...EMPTY });

export class StatsStorage {
	readonly #path: string;
	readonly #data = new Map<string, AccountStats>();
	#writeTimer: ReturnType<typeof setTimeout> | null = null;
	#pending: Promise<void> = Promise.resolve();
	#writeDelayMs: number;

	constructor(
		directory: string,
		{ writeDelayMs = 10_000 }: { writeDelayMs?: number } = {},
	) {
		this.#path = convertRelativePath(`${directory}/stats.json`);
		this.#writeDelayMs = writeDelayMs;
	}

	get(username: string): AccountStats {
		return this.#data.get(username.toLowerCase()) ?? emptyStats();
	}

	async load(): Promise<void> {
		const file = Bun.file(this.#path);

		if (!(await file.exists())) {
			return;
		}

		try {
			const parsed = statsFileSchema.safeParse(await file.json());

			if (parsed.success) {
				for (const [username, stats] of Object.entries(parsed.data)) {
					// Zod defaults already fill every field; no merge needed.
					this.#data.set(username.toLowerCase(), stats);
				}
			}
		} catch {
			// A corrupt stats file must never stop the booster from running.
		}
	}

	record(username: string, playedMs: number): void {
		if (!Number.isFinite(playedMs) || playedMs <= 0) {
			return;
		}

		const key = username.toLowerCase();
		const current = this.#data.get(key) ?? emptyStats();

		this.#data.set(key, {
			totalPlayedMs: current.totalPlayedMs + playedMs,
			sessions: current.sessions + 1,
			lastPlayedAt: Date.now(),
		});

		this.#scheduleWrite();
	}

	#enqueueWrite(): void {
		this.#pending = this.#pending.then(() => this.#write());
	}

	#scheduleWrite(): void {
		if (this.#writeTimer !== null) {
			clearTimeout(this.#writeTimer);
		}

		this.#writeTimer = setTimeout(() => {
			this.#writeTimer = null;
			this.#enqueueWrite();
		}, this.#writeDelayMs);

		// Never hold the process open just to persist statistics.
		this.#writeTimer.unref?.();
	}

	/** Writes any pending statistics immediately. */
	async flush(): Promise<void> {
		if (this.#writeTimer !== null) {
			clearTimeout(this.#writeTimer);
			this.#writeTimer = null;
			this.#enqueueWrite();
		}

		await this.#pending;
	}

	async #write(): Promise<void> {
		try {
			const payload = Object.fromEntries(this.#data);
			await Bun.write(this.#path, `${JSON.stringify(payload, null, 2)}\n`, {
				mode: 0o600,
			});
		} catch {
			// Statistics are a nice-to-have; never crash the booster over them.
		}
	}
}
