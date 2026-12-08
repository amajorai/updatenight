/**
 * The list's own count of what readers do with an email: opens (the pixel)
 * and clicks (the tracked links). Each one is written to the delivery row
 * and the issue numbers. The provider's delivery events (delivered,
 * bounced, complained, failed) are in provider-events.ts.
 *
 * Every count moves on a change of the row only (a filter on the old
 * value), so a repeated request counts once. Mail privacy features preload
 * pixels (Apple Mail does for every email), so an open is a hint, not proof
 * a person read it; the first open time is stored and nothing more clever
 * is tried.
 */
import { NewsletterDelivery, NewsletterIssue } from "@updatenight/db";
import {
	readNewsletterTokenKeys,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";

type Env = Record<string, string | undefined>;

/**
 * Past this many, a delivery's own opens and clicks stop counting. A
 * person never gets near it; a script that loads one pixel in a loop
 * stops moving the issue numbers.
 */
export const MAX_COUNTED_PER_DELIVERY = 50;

/**
 * A delivery the provider took. A queued or refused email has no opens,
 * and no provider event is applied to it (provider-events.ts).
 */
export const HANDED_OVER = { $nin: ["queued", "failed"] };

export interface EventDeps {
	env?: Env;
	now?: Date;
}

function verified(token: unknown, purpose: "click" | "open", deps: EventDeps) {
	const verdict = verifyNewsletterToken(
		readNewsletterTokenKeys(deps.env ?? process.env),
		token,
		purpose,
		deps.now ?? new Date()
	);
	return verdict.ok ? verdict.claims : null;
}

/** Counts one open of a delivery: the first one also counts the reader. */
async function countOpen(deliveryId: unknown, now: Date): Promise<boolean> {
	const first = await NewsletterDelivery.findOneAndUpdate(
		{ _id: deliveryId, status: HANDED_OVER, firstOpenedAt: { $exists: false } },
		{ $set: { firstOpenedAt: now, lastOpenedAt: now }, $inc: { opens: 1 } }
	)
		.select("issueId")
		.lean<{ issueId: unknown } | null>();
	if (first) {
		await NewsletterIssue.updateOne(
			{ _id: first.issueId },
			{ $inc: { "stats.opened": 1, "stats.opens": 1 } }
		);
		return true;
	}
	const again = await NewsletterDelivery.findOneAndUpdate(
		{
			_id: deliveryId,
			status: HANDED_OVER,
			opens: { $lt: MAX_COUNTED_PER_DELIVERY },
		},
		{ $set: { lastOpenedAt: now }, $inc: { opens: 1 } }
	)
		.select("issueId")
		.lean<{ issueId: unknown } | null>();
	if (again) {
		await NewsletterIssue.updateOne(
			{ _id: again.issueId },
			{ $inc: { "stats.opens": 1 } }
		);
	}
	return again !== null;
}

/**
 * Records a load of the open pixel. True when it was counted. A bad token
 * is ignored: the pixel answers the same either way.
 */
export function recordOpen(
	token: unknown,
	deps: EventDeps = {}
): Promise<boolean> {
	const claims = verified(token, "open", deps);
	if (!claims) {
		return Promise.resolve(false);
	}
	return countOpen(claims.id, deps.now ?? new Date());
}

/** Only a web address is ever a redirect target, whatever is stored. */
function safeTarget(url: unknown): string | null {
	if (typeof url !== "string" || !URL.canParse(url)) {
		return null;
	}
	const parsed = new URL(url);
	return parsed.protocol === "https:" || parsed.protocol === "http:"
		? parsed.href
		: null;
}

async function countClick(
	delivery: { _id: unknown; issueId: unknown },
	linkIndex: number,
	now: Date
): Promise<void> {
	const counted = await NewsletterDelivery.updateOne(
		{ _id: delivery._id, clicks: { $lt: MAX_COUNTED_PER_DELIVERY } },
		{ $inc: { clicks: 1 } }
	);
	if (!counted.modifiedCount) {
		return;
	}
	const issueInc: Record<string, number> = {
		"stats.clicks": 1,
		[`links.${linkIndex}.clicks`]: 1,
	};
	const firstOnLink = await NewsletterDelivery.updateOne(
		{ _id: delivery._id, clickedLinks: { $ne: linkIndex } },
		{ $addToSet: { clickedLinks: linkIndex } }
	);
	if (firstOnLink.modifiedCount) {
		issueInc[`links.${linkIndex}.uniqueClicks`] = 1;
	}
	const firstClick = await NewsletterDelivery.updateOne(
		{ _id: delivery._id, firstClickedAt: { $exists: false } },
		{ $set: { firstClickedAt: now } }
	);
	if (firstClick.modifiedCount) {
		issueInc["stats.clicked"] = 1;
	}
	// A click is also an open when the pixel was blocked.
	const firstOpen = await NewsletterDelivery.updateOne(
		{ _id: delivery._id, firstOpenedAt: { $exists: false } },
		{ $set: { firstOpenedAt: now, lastOpenedAt: now }, $inc: { opens: 1 } }
	);
	if (firstOpen.modifiedCount) {
		issueInc["stats.opened"] = 1;
		issueInc["stats.opens"] = 1;
	}
	await NewsletterIssue.updateOne(
		{ _id: delivery.issueId },
		{ $inc: issueInc }
	);
}

/**
 * Records a click on a tracked link and returns where the reader goes. The
 * address is read from the stored links of the issue by the index the
 * signed token carries, never from the request. Null for a bad token or a
 * link that is not stored: the caller then sends the reader to the site.
 */
export async function recordClick(
	token: unknown,
	deps: EventDeps = {}
): Promise<string | null> {
	const claims = verified(token, "click", deps);
	if (claims?.linkIndex == null) {
		return null;
	}
	const linkIndex = claims.linkIndex;
	const delivery = await NewsletterDelivery.findOne({
		_id: claims.id,
		status: HANDED_OVER,
	})
		.select("issueId")
		.lean<{ _id: unknown; issueId: unknown } | null>();
	if (!delivery) {
		return null;
	}
	const issue = await NewsletterIssue.findById(delivery.issueId)
		.select({ links: { $slice: [linkIndex, 1] } })
		.lean<{ links?: { url?: unknown }[] } | null>();
	const target = safeTarget(issue?.links?.[0]?.url);
	if (!target) {
		return null;
	}
	await countClick(delivery, linkIndex, deps.now ?? new Date());
	return target;
}
