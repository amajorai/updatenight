/**
 * Runs outreach inside the API server, only when
 * OUTREACH_SCHEDULER_ENABLED is "true": a send tick every minute (which
 * sends nothing while the kill switch is on or the first send is not
 * approved), and once a day the P1 finder and the blocklist check of the
 * sending domain. Without the setting nothing is loaded.
 */
import { randomUUID } from "node:crypto";
import { serverStop } from "@updatenight/config/server-stop";

const TICK_MS = 60 * 1000;
const DAILY_MS = 24 * 60 * 60 * 1000;
const FIRST_DAILY_DELAY_MS = 5 * 60 * 1000;

export async function startOutreachInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (source.OUTREACH_SCHEDULER_ENABLED?.trim() !== "true") {
		return;
	}
	const [
		{ outreachConfig, outreachRuntime },
		{ runSendTick },
		{ runFinder },
		{ checkSpamhausDbl },
	] = await Promise.all([
		import("./runtime.ts"),
		import("@updatenight/scraper/outreach/run-send"),
		import("@updatenight/scraper/outreach/finder"),
		import("@updatenight/scraper/outreach/blocklist"),
	]);
	const owner = `server-${randomUUID()}`;
	const log = (line: string) => console.log(`[outreach] ${line}`);
	let ticking = false;

	async function tick() {
		if (ticking) {
			return;
		}
		ticking = true;
		try {
			const runtime = await outreachRuntime(outreachConfig(source));
			const result = await runSendTick({
				config: runtime.config,
				directory: runtime.directory,
				now: () => new Date(),
				owner,
				pages: runtime.pages,
				provider: runtime.provider,
				store: runtime.store,
			});
			if (result.sent) {
				log(`sent ${result.templateId} to ${result.masked}`);
			}
		} catch (error) {
			log(
				`send tick failed: ${error instanceof Error ? error.message : "error"}`
			);
		} finally {
			ticking = false;
		}
	}

	async function daily() {
		try {
			const runtime = await outreachRuntime(outreachConfig(source));
			const { store } = runtime;
			const blocklist = await checkSpamhausDbl(
				runtime.config.sender.address.split("@")[1] ?? ""
			);
			await store.updateState({
				blocklistCheckedAt: new Date(),
				blocklistResult: blocklist,
			});
			if (blocklist === "listed") {
				await store.logEvent(
					"blocklist",
					"sending domain listed on the Spamhaus DBL"
				);
			}
			const state = await store.getState();
			const result = await runFinder(
				{
					config: runtime.config,
					directory: runtime.directory,
					now: new Date(),
					pages: runtime.pages,
					source: runtime.finderSource,
					state,
					store,
				},
				state.finderCursor
			);
			await store.updateState({ finderCursor: result.cursor });
		} catch (error) {
			log(
				`daily run failed: ${error instanceof Error ? error.message : "error"}`
			);
		}
	}

	setInterval(() => {
		if (!serverStop.stopping()) {
			serverStop.hold("outreach mail", tick).catch(() => undefined);
		}
	}, TICK_MS);
	serverStop.setTimer(() => {
		daily().catch(() => undefined);
		setInterval(() => {
			if (!serverStop.stopping()) {
				daily().catch(() => undefined);
			}
		}, DAILY_MS);
	}, FIRST_DAILY_DELAY_MS);
	log("scheduler started");
}
