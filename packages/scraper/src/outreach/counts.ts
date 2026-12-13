/**
 * The send counts the caps and ceilings read: every first email and
 * follow-up the provider accepted (a send useSend suppressed did not go
 * out and does not count).
 */
import type { SendCounts } from "./caps.ts";
import { DAY_MS } from "./config.ts";
import type { OutreachStore } from "./store.ts";
import { startOfSgtDay, startOfSgtYear } from "./time.ts";
import { type MessageStatus, SEGMENTS } from "./types.ts";

export const ACCEPTED_STATUSES: MessageStatus[] = [
	"sent",
	"delivered",
	"bounced",
	"complained",
];

export async function readSendCounts(
	store: OutreachStore,
	now: Date
): Promise<SendCounts> {
	const count = (since: Date, segment?: (typeof SEGMENTS)[number]) =>
		store.countMessages({
			since,
			kinds: ["first", "followup"],
			statuses: ACCEPTED_STATUSES,
			...(segment ? { segment } : {}),
		});
	const dayStart = startOfSgtDay(now);
	const [today, last24h, last30d, year, ...bySegment] = await Promise.all([
		count(dayStart),
		count(new Date(now.getTime() - DAY_MS)),
		count(new Date(now.getTime() - 30 * DAY_MS)),
		count(startOfSgtYear(now)),
		...SEGMENTS.map((segment) => count(dayStart, segment)),
	]);
	const todayBySegment: SendCounts["todayBySegment"] = {};
	for (const [index, segment] of SEGMENTS.entries()) {
		todayBySegment[segment] = bySegment[index] ?? 0;
	}
	return {
		today: today ?? 0,
		last24h: last24h ?? 0,
		last30d: last30d ?? 0,
		year: year ?? 0,
		todayBySegment,
	};
}
