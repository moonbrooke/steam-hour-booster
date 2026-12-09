import type { Bot } from "./bot";
import { Logger } from "./logger";
import type { StatsStorage } from "./stats-storage";

const log = new Logger({ scope: "shutdown" });

let inFlight: Promise<never> | null = null;

type Outcome = { ok: true } | { ok: false; reason: "error" | "timeout" };

const TIMED_OUT = Symbol("timed-out");

const withTimeout = async (
	promise: Promise<unknown>,
	ms: number,
	label: string,
): Promise<Outcome> => {
	const { promise: expired, resolve } =
		Promise.withResolvers<typeof TIMED_OUT>();

	const timer = setTimeout(() => resolve(TIMED_OUT), ms);
	timer.unref?.();

	try {
		const result = await Promise.race([promise, expired]);

		return result === TIMED_OUT
			? { ok: false, reason: "timeout" }
			: { ok: true };
	} catch (error) {
		log.error(`${label} failed.`, error);
		return { ok: false, reason: "error" };
	} finally {
		clearTimeout(timer);
	}
};

// Upper bound on how long a single account may take to log out.
const PER_BOT_TIMEOUT = 20 * 1000;
const STATS_FLUSH_TIMEOUT = 5000;

// Logs out every bot, flushes statistics and exits.
export const shutdown = (
	bots: readonly Bot[],
	stats: StatsStorage | null,
	code: number,
	reason: string,
): Promise<never> => {
	if (inFlight !== null) {
		return inFlight;
	}

	inFlight = (async (): Promise<never> => {
		log.info(`\n💀 Shutting down (${reason})...`);

		// Bots are independent connections: log them out concurrently instead
		// of paying up to PER_BOT_TIMEOUT per bot sequentially.
		await Promise.all(
			bots.map(async (bot) => {
				bot.shutdown(reason);

				const outcome = await withTimeout(
					bot.logout(),
					PER_BOT_TIMEOUT,
					`[${bot.username}] Logout`,
				);

				const suffix = !outcome.ok
					? outcome.reason === "timeout"
						? " (timed out)"
						: " (failed)"
					: "";

				log.info(`[${bot.username}] Logged off.${suffix}`);
			}),
		);

		const flushed = await withTimeout(
			stats?.flush() ?? Promise.resolve(),
			STATS_FLUSH_TIMEOUT,
			"Stats flush",
		);

		if (!flushed.ok) {
			log.info("Statistics were not fully saved.");
		}

		process.exit(code);
	})();

	return inFlight;
};

const SHUTDOWN_SIGNALS = ["SIGINT", "SIGTERM"] as const;

export const registerShutdownHandlers = (
	bots: readonly Bot[],
	stats: StatsStorage | null,
): void => {
	for (const signal of SHUTDOWN_SIGNALS) {
		process.on(signal, () => {
			void shutdown(bots, stats, 0, signal);
		});
	}

	process.on("uncaughtException", (error) => {
		log.error("Uncaught exception:", error);
		void shutdown(bots, stats, 1, "uncaughtException");
	});

	process.on("unhandledRejection", (reason) => {
		log.error("Unhandled rejection:", reason);
		void shutdown(bots, stats, 1, "unhandledRejection");
	});
};
