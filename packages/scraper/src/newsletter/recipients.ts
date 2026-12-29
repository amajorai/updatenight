/**
 * Who gets an issue. The weekly digest goes to every active reader with it
 * on. The daily digest is part of the paid plans, so it goes only to active
 * readers with it on whose linked account has a paid plan at the moment of
 * the send: a reader without an account, or whose plan ended, gets no daily
 * whatever their row says. The plan is read from the Subscription row of the
 * account, through the same function as the rest of the site.
 *
 * For You is made from what an account saved and read, so it goes only to
 * active readers who turned it on and are linked to an account.
 */
import { isPlanTier } from "@updatenight/config/constants";
import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import type { NewsletterKind } from "@updatenight/types/newsletter";
import type { ReaderNow, RecipientRow, SendStore } from "./send-store.ts";

/** The field of a reader row that says whether they asked for a kind. */
export const CADENCE_FIELDS = {
	weekly: "weekly",
	daily: "daily",
	"for-you": "forYou",
} as const satisfies Record<NewsletterKind, keyof ReaderNow>;

/** Readers read and queued per database round trip. */
export const RECIPIENT_PAGE_SIZE = 500;

/**
 * True when a plan includes the daily digest: every paid plan, the ones on
 * sale (Pro, Lifetime) and the legacy ones (Studio, Team). Anything else,
 * an unknown name included, is the free plan.
 */
export function dailyIncluded(
	tier: string,
	sold: boolean = DAILY_DIGEST_SOLD
): boolean {
	return sold && isPlanTier(tier) && tier !== "free";
}

/**
 * Whether a reader, as stored right now, may get an issue of a kind. For
 * the daily kind `paid` says whether their account has a paid plan now.
 */
export function mayReceive(
	reader: Pick<ReaderNow, "daily" | "forYou" | "status" | "userId" | "weekly">,
	kind: NewsletterKind,
	paid: boolean
): boolean {
	if (reader.status !== "active") {
		return false;
	}
	if (kind === "weekly") {
		return reader.weekly;
	}
	if (kind === "for-you") {
		return reader.forYou === true && reader.userId !== null;
	}
	return reader.daily && reader.userId !== null && paid;
}

/** The readers of one page that may get the kind. */
async function eligibleOfPage(
	store: SendStore,
	kind: NewsletterKind,
	page: RecipientRow[],
	now: Date
): Promise<RecipientRow[]> {
	if (kind === "weekly") {
		return page;
	}
	if (kind === "for-you") {
		return page.filter((row) => row.userId !== null);
	}
	const userIds = page.flatMap((row) => (row.userId ? [row.userId] : []));
	const paid = await store.paidUserIds(userIds, now);
	return page.filter((row) => row.userId !== null && paid.has(row.userId));
}

/**
 * Writes a queued delivery row for every reader the issue is for, page by
 * page, and answers how many rows the issue has. A reader who already has a
 * row (a run that stopped while it queued) is not queued twice.
 */
export async function queueRecipients(
	store: SendStore,
	issue: { id: string; kind: NewsletterKind },
	now: Date
): Promise<number> {
	let afterId: string | null = null;
	for (;;) {
		const page = await store.recipientPage(
			issue.kind,
			afterId,
			RECIPIENT_PAGE_SIZE
		);
		const last = page.at(-1);
		if (!last) {
			break;
		}
		const readers = await eligibleOfPage(store, issue.kind, page, now);
		if (readers.length > 0) {
			await store.queueDeliveries(issue.id, readers);
		}
		afterId = last.id;
	}
	return store.countDeliveries(issue.id);
}

/**
 * Whether the reader of a queued row may still get the issue, read again
 * right before their email: an unsubscribe, a bounce, a complaint or an
 * ended plan since the send started wins over the list.
 */
export async function stillReceives(
	store: SendStore,
	subscriberId: string,
	kind: NewsletterKind,
	now: Date
): Promise<ReaderNow | null> {
	const reader = await store.readerNow(subscriberId);
	if (!reader) {
		return null;
	}
	let paid = false;
	if (kind === "daily" && reader.userId) {
		paid = (await store.paidUserIds([reader.userId], now)).has(reader.userId);
	}
	return mayReceive(reader, kind, paid) ? reader : null;
}
