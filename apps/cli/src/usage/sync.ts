import {
	USAGE_SYNC_MAX_DAYS,
	USAGE_SYNC_MAX_ROWS,
	USAGE_TOOLS,
	type UsageDayRow,
	type UsageSyncBody,
} from "@updatenight/types/usage";
import { z } from "zod";
import { type Fetcher, resolveApiBase } from "../api.ts";
import { terminalText } from "../security.ts";
import { PRICES_AS_OF } from "./prices.ts";
import { localDay, windowStart } from "./rows.ts";

const REQUEST_TIMEOUT_MS = 30_000;
const USAGE_SYNC_OFF = "usage-sync-off";

/**
 * The body `un usage --sync` sends: the rows of the last USAGE_SYNC_MAX_DAYS
 * days, newest days first, at most USAGE_SYNC_MAX_ROWS rows. The server
 * replaces what this computer stored for every day it receives, so a day is
 * sent whole or not at all: when there are too many rows, the oldest days are
 * left out.
 */
export const buildSyncBody = (
	rows: readonly UsageDayRow[],
	now: Date = new Date(),
): UsageSyncBody => {
	const firstDay = localDay(windowStart(USAGE_SYNC_MAX_DAYS, now));
	const today = localDay(now);
	const byDay = new Map<string, UsageDayRow[]>();
	for (const row of rows) {
		if (row.day >= firstDay && row.day <= today) {
			byDay.set(row.day, [...(byDay.get(row.day) ?? []), row]);
		}
	}
	const kept: UsageDayRow[] = [];
	for (const day of [...byDay.keys()].sort().reverse()) {
		const dayRows = byDay.get(day) ?? [];
		if (kept.length + dayRows.length > USAGE_SYNC_MAX_ROWS) {
			break;
		}
		kept.push(...dayRows);
	}
	return { pricesAsOf: PRICES_AS_OF, rows: kept };
};

/** One line that says exactly what a sync sends. */
export const describeSyncBody = (body: UsageSyncBody): string => {
	const days = [...new Set(body.rows.map((row) => row.day))].sort();
	const tools = USAGE_TOOLS.filter((tool) =>
		body.rows.some((row) => row.tool === tool),
	);
	const range = days.length > 0 ? ` (${days[0]} to ${days.at(-1)})` : "";
	const device = body.device ? " · a random id for this computer" : "";
	return `Sending ${body.rows.length} rows · ${days.length} days${range} · tools: ${tools.join(", ") || "none"}${device} · totals only, no prompts, code or paths`;
};

const syncResultSchema = z.object({
	/** Null while the person's profile is not public. */
	profileUrl: z.string().nullable(),
	stored: z.number().int().nonnegative(),
});

const syncErrorSchema = z
	.object({ error: z.string().optional(), message: z.string().optional() })
	.passthrough();

export type UsageSyncResult =
	| {
			readonly status: "stored";
			readonly stored: number;
			readonly profileUrl: string | null;
	  }
	| { readonly status: "off"; readonly message: string };

const readJson = async (response: Response): Promise<unknown> => {
	try {
		return await response.json();
	} catch {
		return null;
	}
};

/**
 * POSTs a sync body to `${apiUrl}/api/usage/sync` with the signed-in token,
 * the same way the other signed-in CLI requests send it.
 */
export const postUsageSync = async (options: {
	readonly baseUrl?: string;
	readonly body: UsageSyncBody;
	readonly fetcher?: Fetcher;
	readonly token: string;
}): Promise<UsageSyncResult> => {
	const baseUrl = resolveApiBase(
		options.baseUrl !== undefined
			? { UPDATENIGHT_API_URL: options.baseUrl }
			: process.env,
	);
	const fetcher = options.fetcher ?? fetch;
	const response = await fetcher(new URL("/api/usage/sync", baseUrl), {
		body: JSON.stringify(options.body),
		headers: {
			accept: "application/json",
			authorization: `Bearer ${options.token}`,
			"content-type": "application/json",
		},
		method: "POST",
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});
	const json = await readJson(response);
	if (response.ok) {
		const result = syncResultSchema.parse(json);
		return { status: "stored", ...result };
	}
	const error = syncErrorSchema.safeParse(json);
	const message = error.success ? error.data.message : undefined;
	if (
		response.status === 403 &&
		error.success &&
		error.data.error === USAGE_SYNC_OFF
	) {
		return {
			message: terminalText(
				message ??
					"Usage sync is off for your account. Turn it on in your Update Night profile settings, then run un usage --sync again.",
			),
			status: "off",
		};
	}
	if (response.status === 401) {
		throw new Error("Your sign-in has expired. Run un login, then try again.");
	}
	if (response.status === 404) {
		throw new Error(
			"Usage sync is not available on Update Night right now. Nothing was stored.",
		);
	}
	throw new Error(
		`Usage sync failed: ${response.status} ${response.statusText}${message ? ` (${terminalText(message)})` : ""}`,
	);
};
