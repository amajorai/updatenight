import {
	USAGE_NAME_MAX,
	USAGE_PERIODS,
	USAGE_RANKS,
	USAGE_SYNC_MAX_DAYS,
	USAGE_SYNC_MAX_ROWS,
	USAGE_TOOLS,
	type UsageDayRow,
} from "@updatenight/types/usage";
import { z } from "zod";

/**
 * What POST /api/usage/sync and the other usage routes accept. A sync holds
 * totals only, so anything that looks like a path, a prompt or a runaway
 * number is refused before it is stored.
 */

const DAY_MS = 86_400_000;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
/** A path separator, a drive letter or a URL scheme: a project is a name. */
const PATH_LIKE = /[/\\:]/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it refuses
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Most tokens of one kind one row may hold: 100 billion. */
export const USAGE_MAX_TOKENS = 100_000_000_000;
/** Most US dollars one row may hold. */
export const USAGE_MAX_COST_USD = 100_000;

/** The day number (days since 1970-01-01) of a real YYYY-MM-DD, or null. */
export function dayNumber(day: string): number | null {
	const parts = DAY_PATTERN.exec(day);
	if (!parts) {
		return null;
	}
	const [year, month, date] = [
		Number(parts[1]),
		Number(parts[2]),
		Number(parts[3]),
	];
	const time = Date.UTC(year, month - 1, date);
	const real = new Date(time);
	if (
		real.getUTCFullYear() !== year ||
		real.getUTCMonth() !== month - 1 ||
		real.getUTCDate() !== date
	) {
		return null;
	}
	return time / DAY_MS;
}

/** The YYYY-MM-DD of a day number. */
export function dayString(day: number): string {
	return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Today's day number in UTC. */
export function todayNumber(now: Date = new Date()): number {
	return Math.floor(now.getTime() / DAY_MS);
}

const tokens = z.number().int().nonnegative().max(USAGE_MAX_TOKENS);

const nameField = z
	.string()
	.trim()
	.max(USAGE_NAME_MAX)
	.refine((value) => !CONTROL.test(value), "No control characters.");

const dateField = z
	.string()
	.refine((value) => dayNumber(value) !== null, "Use a real YYYY-MM-DD.");

const rowSchema = z.object({
	cacheReadTokens: tokens,
	cacheWriteTokens: tokens,
	costUsd: z.number().finite().nonnegative().max(USAGE_MAX_COST_USD),
	day: dateField,
	inputTokens: tokens,
	model: nameField.pipe(z.string().min(1)),
	outputTokens: tokens,
	project: nameField.refine(
		(value) => !PATH_LIKE.test(value),
		"Send the folder's name, not a path."
	),
	tool: z.enum(USAGE_TOOLS),
});

/**
 * The days a sync may send: from USAGE_SYNC_MAX_DAYS back to today. A day is
 * the sender's local day, which may run one day ahead of UTC.
 */
export function syncDayWindow(now: Date = new Date()): {
	newest: number;
	oldest: number;
} {
	const today = todayNumber(now);
	return { newest: today + 1, oldest: today - USAGE_SYNC_MAX_DAYS };
}

export const usageSyncSchema = z
	.object({
		// Only a UUID, so the name of a computer can never be stored.
		device: z.uuid().optional(),
		pricesAsOf: dateField,
		rows: z.array(rowSchema).max(USAGE_SYNC_MAX_ROWS),
	})
	.superRefine((body, context) => {
		const { newest, oldest } = syncDayWindow();
		body.rows.forEach((row, index) => {
			const day = dayNumber(row.day) ?? 0;
			if (day > newest) {
				context.addIssue({
					code: "custom",
					message: "A day may not be in the future.",
					path: ["rows", index, "day"],
				});
			} else if (day < oldest) {
				context.addIssue({
					code: "custom",
					message: `Send at most the last ${USAGE_SYNC_MAX_DAYS} days.`,
					path: ["rows", index, "day"],
				});
			}
		});
	});

export type UsageSyncInput = z.infer<typeof usageSyncSchema>;

/** What makes a stored row one row: its day, tool, model and project. */
export const usageRowKey = (
	row: Pick<UsageDayRow, "day" | "model" | "project" | "tool">
): string => [row.day, row.tool, row.model, row.project].join("\u0000");

/**
 * The rows of a sync with one row per day, tool, model and project. Two
 * working folders can share a name, so rows with one key are added up.
 */
export function mergeUsageRows(rows: readonly UsageDayRow[]): UsageDayRow[] {
	const merged = new Map<string, UsageDayRow>();
	for (const row of rows) {
		const key = usageRowKey(row);
		const seen = merged.get(key);
		merged.set(
			key,
			seen
				? {
						...seen,
						cacheReadTokens: seen.cacheReadTokens + row.cacheReadTokens,
						cacheWriteTokens: seen.cacheWriteTokens + row.cacheWriteTokens,
						costUsd: seen.costUsd + row.costUsd,
						inputTokens: seen.inputTokens + row.inputTokens,
						outputTokens: seen.outputTokens + row.outputTokens,
					}
				: { ...row }
		);
	}
	return [...merged.values()];
}

export const usageSettingsSchema = z
	.object({
		usageOnLeaderboard: z.boolean().optional(),
		usageSharing: z.boolean().optional(),
	})
	.strict();

export const leaderboardQuerySchema = z.object({
	limit: z.coerce.number().int().min(1).max(100).default(50),
	period: z.enum(USAGE_PERIODS).default("week"),
	rank: z.enum(USAGE_RANKS).default("tokens"),
});
