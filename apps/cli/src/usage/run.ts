import { USAGE_SYNC_MAX_DAYS } from "@updatenight/types/usage";
import { configStore } from "../config.ts";
import { terminalJson, terminalText } from "../security.ts";
import { loadDeviceId } from "./device.ts";
import { PRICES_AS_OF } from "./prices.ts";
import { formatUsageReport, type UsageGrouping } from "./report.ts";
import { buildDayRows, windowDays, windowStart } from "./rows.ts";
import { scanUsage } from "./scan.ts";
import { buildSyncBody, describeSyncBody, postUsageSync } from "./sync.ts";

export interface UsageRunOptions {
	readonly by: UsageGrouping | null;
	readonly days: number;
	readonly json: boolean;
	readonly sync: boolean;
}

const syncUsage = async (write: (line: string) => void): Promise<void> => {
	const config = await configStore.load();
	if (!config.token) {
		throw new Error("Not signed in. Run un login first, then un usage --sync.");
	}
	const now = new Date();
	const events = await scanUsage(windowStart(USAGE_SYNC_MAX_DAYS, now));
	const totals = buildSyncBody(buildDayRows(events), now);
	if (totals.rows.length === 0) {
		write("No token usage found in local logs. Nothing was sent.");
		return;
	}
	const body = { ...totals, device: await loadDeviceId() };
	write(describeSyncBody(body));
	const result = await postUsageSync({ body, token: config.token });
	if (result.status === "off") {
		write(result.message);
		process.exitCode = 1;
		return;
	}
	write(
		result.profileUrl
			? `Stored ${result.stored} rows. Your usage: ${terminalText(result.profileUrl)}`
			: `Stored ${result.stored} rows. Make your profile public on Update Night to show them.`,
	);
};

/** Runs `un usage`. Nothing leaves this machine unless `sync` is set. */
export const runUsage = async (
	options: UsageRunOptions,
	write: (line: string) => void,
): Promise<void> => {
	if (options.sync) {
		await syncUsage(write);
		return;
	}
	const now = new Date();
	const days = windowDays(options.days, now);
	const rows = buildDayRows(await scanUsage(windowStart(options.days, now)));
	if (options.json) {
		write(
			terminalJson({
				days: options.days,
				from: days[0],
				pricesAsOf: PRICES_AS_OF,
				rows,
				to: days.at(-1),
			}),
		);
		return;
	}
	write(formatUsageReport({ by: options.by, days, rows }));
};
