import type { UsageDayRow, UsageTool } from "@updatenight/types/usage";
import { isEmptyEvent, type UsageEvent } from "./event.ts";
import { eventCostUsd } from "./prices.ts";

const COST_DECIMALS = 1_000_000;
const MS_PER_DAY = 86_400_000;

const pad = (value: number): string => String(value).padStart(2, "0");

/** The local calendar day of a time, as YYYY-MM-DD. */
export const localDay = (time: number | Date): string => {
	const date = new Date(time);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * The first millisecond of a window of `days` local days that ends today:
 * `days: 1` is today since midnight.
 */
export const windowStart = (days: number, now: Date = new Date()): number =>
	new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate() - (days - 1),
	).getTime();

/** The local days of a window, oldest first. */
export const windowDays = (days: number, now: Date = new Date()): string[] => {
	const start = windowStart(days, now);
	return Array.from({ length: days }, (_, index) =>
		// Noon avoids skipping or repeating a day at a clock change.
		localDay(start + index * MS_PER_DAY + MS_PER_DAY / 2),
	);
};

interface MutableRow {
	cacheReadTokens: number;
	cacheWriteTokens: number;
	costUsd: number;
	readonly day: string;
	inputTokens: number;
	readonly model: string;
	outputTokens: number;
	readonly project: string;
	readonly tool: UsageTool;
}

const ROW_KEY_SEPARATOR = "\u0000";

/**
 * Adds up requests into one row per local day, tool, model and project,
 * priced request by request so per-request price tiers apply. Rows come out
 * sorted by day, tool, model, then project.
 */
export const buildDayRows = (events: readonly UsageEvent[]): UsageDayRow[] => {
	const rows = new Map<string, MutableRow>();
	for (const event of events) {
		if (isEmptyEvent(event)) {
			continue;
		}
		const day = localDay(event.time);
		const key = [day, event.tool, event.model, event.project].join(
			ROW_KEY_SEPARATOR,
		);
		let row = rows.get(key);
		if (!row) {
			row = {
				cacheReadTokens: 0,
				cacheWriteTokens: 0,
				costUsd: 0,
				day,
				inputTokens: 0,
				model: event.model,
				outputTokens: 0,
				project: event.project,
				tool: event.tool,
			};
			rows.set(key, row);
		}
		row.inputTokens += event.inputTokens;
		row.outputTokens += event.outputTokens;
		row.cacheReadTokens += event.cacheReadTokens;
		row.cacheWriteTokens += event.cacheWriteTokens;
		row.costUsd += eventCostUsd(event) ?? 0;
	}
	return [...rows.entries()]
		.sort(([a], [b]) => (a < b ? -1 : Number(a > b)))
		.map(([, row]) => ({
			...row,
			costUsd: Math.round(row.costUsd * COST_DECIMALS) / COST_DECIMALS,
		}));
};
