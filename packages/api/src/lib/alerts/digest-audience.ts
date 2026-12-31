import { ARCHIVE_KINDS, type ArchiveKind } from "@updatenight/types/newsletter";

/** Which sent issues get an alert, and which members can open them. */

const DIGEST_LOOKBACK_MS = 24 * 60 * 60 * 1000;
const PLAN_BATCH = 20;

/**
 * The issues of the last day that no alert went out for yet. Only kinds with
 * a public page: a For You issue differs per reader, so its link opens
 * nothing.
 */
export function unalertedDigests(now: Date) {
	return {
		alertsSentAt: { $exists: false },
		kind: { $in: [...ARCHIVE_KINDS] },
		sentAt: { $gte: new Date(now.getTime() - DIGEST_LOOKBACK_MS) },
		status: "sent",
	};
}

type IncludesDaily = (userId: string, now: Date) => Promise<boolean>;

async function planIncludesDaily(userId: string, now: Date): Promise<boolean> {
	const { accountIncludesDaily } = await import("@updatenight/scraper");
	return await accountIncludesDaily(userId, now);
}

/** The members who can open an issue: a daily one needs a plan with it. */
export async function digestAudience(
	kind: ArchiveKind,
	members: readonly string[],
	now: Date,
	includesDaily: IncludesDaily = planIncludesDaily
): Promise<string[]> {
	if (kind === "weekly") {
		return [...members];
	}
	const audience: string[] = [];
	for (let start = 0; start < members.length; start += PLAN_BATCH) {
		const batch = members.slice(start, start + PLAN_BATCH);
		const included = await Promise.all(
			batch.map((userId) => includesDaily(userId, now))
		);
		audience.push(...batch.filter((_, index) => included[index]));
	}
	return audience;
}
