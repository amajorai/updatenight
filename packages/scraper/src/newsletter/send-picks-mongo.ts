/**
 * The picks part of a send on the database. The candidates and profiles
 * are for-you.ts; this file adds who comes next in the queue and the
 * guarded write of a reader's links onto the issue.
 */
import {
	NewsletterDelivery,
	NewsletterIssue,
	NewsletterSubscriber,
} from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { forYouCandidates, readerProfile } from "./for-you.ts";
import type { NewIssueLink, PicksStore } from "./send-picks.ts";

interface QueuedRow {
	subscriberId: unknown;
}

interface AccountRow {
	_id: unknown;
	userId?: unknown;
}

async function upcomingAccounts(
	issueId: string,
	fromDeliveryId: string,
	limit: number
): Promise<string[]> {
	if (!(isObjectId(issueId) && isObjectId(fromDeliveryId))) {
		return [];
	}
	// The same filter and order as claimDelivery in send-store-mongo.ts.
	const rows = await NewsletterDelivery.find({
		issueId,
		status: "queued",
		_id: { $gte: fromDeliveryId },
	})
		.sort({ _id: 1 })
		.limit(limit)
		.select("subscriberId")
		.lean<QueuedRow[]>();
	const subscriberIds = rows.map((row) => String(row.subscriberId));
	if (subscriberIds.length === 0) {
		return [];
	}
	const readers = await NewsletterSubscriber.find({
		_id: { $in: subscriberIds },
		userId: { $exists: true, $ne: null },
	})
		.select("userId")
		.lean<AccountRow[]>();
	const accountOf = new Map(
		readers.map((row) => [String(row._id), String(row.userId)])
	);
	return subscriberIds.flatMap((id) => {
		const userId = accountOf.get(id);
		return userId ? [userId] : [];
	});
}

async function storeLinks(
	issueId: string,
	links: readonly NewIssueLink[]
): Promise<{ url: string }[]> {
	// One guarded push per url, in order: a url another run stored first
	// matches no issue here and is left alone, so it is stored once.
	for (const link of links) {
		await NewsletterIssue.updateOne(
			{ _id: issueId, "links.url": { $ne: link.url } },
			{
				$push: {
					links: {
						url: link.url,
						label: link.label,
						section: link.section,
						clicks: 0,
						uniqueClicks: 0,
					},
				},
			}
		);
	}
	const row = await NewsletterIssue.findById(issueId)
		.select("links.url")
		.lean<{ links?: { url: string }[] } | null>();
	return (row?.links ?? []).map((link) => ({ url: link.url }));
}

export const mongoPicksStore: PicksStore = {
	candidates: forYouCandidates,
	profile: readerProfile,
	storeLinks,
	upcomingAccounts,
};
