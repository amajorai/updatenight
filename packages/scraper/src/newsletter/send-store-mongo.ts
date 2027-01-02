/**
 * The send store on the database. Every change that two runs could race on
 * is one conditional write: the issue moves from a state only when it is
 * still in it, the lock moves on only for the run that holds the time it
 * set, and a delivery row changes only while it is "queued".
 */
import { tierOfSubscription } from "@updatenight/config/subscription";
import {
	NewsletterDelivery,
	NewsletterIssue,
	NewsletterSubscriber,
	Subscription,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import {
	EMPTY_ISSUE_STATS,
	type IssueBanner,
	type IssueContent,
	type IssueStats,
	type IssueStatus,
	type NewsletterKind,
	type SubscriberStatus,
	UNANSWERED_LEFT_OUT_REASON,
} from "@updatenight/types/newsletter";
import { issueBanner } from "./banner-view.ts";
import { CADENCE_FIELDS, dailyIncluded } from "./recipients.ts";
import type {
	ClaimedDelivery,
	IssueProgress,
	ReaderNow,
	RecipientRow,
	SendIssue,
	SendStore,
} from "./send-store.ts";

interface IssueRow {
	_id: unknown;
	banner?: IssueBanner | null;
	content: IssueContent;
	haltReason?: string | null;
	kind: NewsletterKind;
	links?: { url: string }[];
	periodKey: string;
	slug: string;
	stats?: Partial<IssueStats>;
	status: IssueStatus;
}

interface ReaderRow {
	_id: unknown;
	daily?: boolean;
	email: string;
	forYou?: boolean;
	status: SubscriberStatus;
	userId?: unknown;
	weekly?: boolean;
}

/** The form a reader row made for a test email comes from. */
export const TEST_READER_DETAIL = "test-email";

interface DeliveryRow {
	_id: unknown;
	subscriberId: unknown;
	to: string;
	triedAt?: Date | null;
}

/** A lock that is missing, empty or past: nobody holds the issue. */
function lockFree(now: Date) {
	return {
		$or: [
			{ lockUntil: { $exists: false } },
			{ lockUntil: null },
			{ lockUntil: { $lte: now } },
		],
	};
}

function idOf(value: unknown): string | null {
	return value == null ? null : String(value);
}

function statsOf(stats: Partial<IssueStats> | undefined): IssueStats {
	return { ...EMPTY_ISSUE_STATS, ...stats };
}

async function loadIssue(issueId: string): Promise<SendIssue | null> {
	if (!isObjectId(issueId)) {
		return null;
	}
	const row = await NewsletterIssue.findById(issueId)
		.select("kind periodKey slug status content banner links stats haltReason")
		.lean<IssueRow | null>();
	if (!row) {
		return null;
	}
	return {
		id: String(row._id),
		kind: row.kind,
		periodKey: row.periodKey,
		slug: row.slug,
		status: row.status,
		content: row.content,
		...(row.banner ? { banner: issueBanner(row.banner) } : {}),
		links: (row.links ?? []).map((link) => ({ url: link.url })),
		stats: statsOf(row.stats),
		haltReason: row.haltReason ?? null,
	};
}

async function renewIssue(
	issueId: string,
	held: Date,
	until: Date
): Promise<IssueProgress | null> {
	const row = await NewsletterIssue.findOneAndUpdate(
		{ _id: issueId, status: "sending", lockUntil: held },
		{ $set: { lockUntil: until } },
		{ new: true, projection: { status: 1, stats: 1 } }
	).lean<Pick<IssueRow, "stats" | "status"> | null>();
	if (!row) {
		return null;
	}
	const stats = statsOf(row.stats);
	return {
		status: row.status,
		stats: {
			sent: stats.sent,
			bounced: stats.bounced,
			complained: stats.complained,
		},
	};
}

async function recipientPage(
	kind: NewsletterKind,
	afterId: string | null,
	limit: number
): Promise<RecipientRow[]> {
	const filter: Record<string, unknown> = {
		status: "active",
		[CADENCE_FIELDS[kind]]: true,
	};
	if (kind !== "weekly") {
		// The daily needs a plan and For You an account's saves and picks.
		filter.userId = { $exists: true, $ne: null };
	}
	if (afterId) {
		filter._id = { $gt: afterId };
	}
	const rows = await NewsletterSubscriber.find(filter)
		.sort({ _id: 1 })
		.limit(limit)
		.select("email userId")
		.lean<Pick<ReaderRow, "_id" | "email" | "userId">[]>();
	return rows.map((row) => ({
		id: String(row._id),
		email: row.email,
		userId: idOf(row.userId),
	}));
}

async function paidUserIds(
	userIds: readonly string[],
	now: Date
): Promise<Set<string>> {
	const ids = [...new Set(userIds)].filter(isObjectId);
	if (ids.length === 0) {
		return new Set();
	}
	const rows = await Subscription.find({ userId: { $in: ids } })
		.select("userId tier status currentPeriodEnd expiresAt")
		.lean<
			{
				currentPeriodEnd?: Date | null;
				expiresAt?: Date | null;
				status?: string;
				tier?: string;
				userId: unknown;
			}[]
		>();
	const paid = new Set<string>();
	for (const row of rows) {
		if (dailyIncluded(tierOfSubscription(row, now.getTime()))) {
			paid.add(String(row.userId));
		}
	}
	return paid;
}

async function readerNow(subscriberId: string): Promise<ReaderNow | null> {
	if (!isObjectId(subscriberId)) {
		return null;
	}
	const row = await NewsletterSubscriber.findById(subscriberId)
		.select("email status weekly daily forYou userId")
		.lean<ReaderRow | null>();
	if (!row) {
		return null;
	}
	return {
		email: row.email,
		status: row.status,
		weekly: row.weekly === true,
		daily: row.daily === true,
		forYou: row.forYou === true,
		userId: idOf(row.userId),
	};
}

async function queueDeliveries(
	issueId: string,
	readers: readonly RecipientRow[]
): Promise<number> {
	if (readers.length === 0) {
		return 0;
	}
	// An upsert per reader: the unique index on issue and reader keeps one
	// row each, so queueing again after a stop adds only the missing ones.
	const result = await NewsletterDelivery.bulkWrite(
		readers.map((reader) => ({
			updateOne: {
				filter: { issueId, subscriberId: reader.id },
				update: { $setOnInsert: { to: reader.email, status: "queued" } },
				upsert: true,
			},
		})),
		{ ordered: false }
	);
	return result.upsertedCount;
}

async function claimDelivery(
	issueId: string,
	now: Date,
	staleBefore: Date
): Promise<ClaimedDelivery | null> {
	const row = await NewsletterDelivery.findOneAndUpdate(
		{
			issueId,
			status: "queued",
			$or: [
				{ claimedAt: { $exists: false } },
				{ claimedAt: null },
				{ claimedAt: { $lt: staleBefore } },
			],
		},
		// A stale claim was a try whose answer never came: the earlier of it
		// and a try before becomes triedAt ($min passes over a missing one).
		[
			{
				$set: { triedAt: { $min: ["$triedAt", "$claimedAt"] }, claimedAt: now },
			},
		],
		{
			sort: { _id: 1 },
			new: true,
			projection: { subscriberId: 1, to: 1, triedAt: 1 },
			// Mongoose 9 refuses an update pipeline unless the query asks for one.
			updatePipeline: true,
		}
	).lean<DeliveryRow | null>();
	if (!row) {
		return null;
	}
	return {
		id: String(row._id),
		subscriberId: String(row.subscriberId),
		to: row.to,
		triedAt: row.triedAt ?? null,
	};
}

/** Ends a queued row and counts it on the issue, once. */
async function settleDelivery(
	deliveryId: string,
	issueId: string,
	set: Record<string, unknown>,
	counter: "stats.failed" | "stats.leftOut" | "stats.sent"
): Promise<void> {
	const result = await NewsletterDelivery.updateOne(
		{ _id: deliveryId, status: "queued" },
		{ $set: set, $unset: { claimedAt: 1 } }
	);
	if (result.modifiedCount === 1) {
		await NewsletterIssue.updateOne(
			{ _id: issueId },
			{ $inc: { [counter]: 1 } }
		);
	}
}

export const mongoSendStore: SendStore = {
	loadIssue,
	renewIssue,
	recipientPage,
	paidUserIds,
	readerNow,
	queueDeliveries,
	claimDelivery,

	async beginSend(issueId, from, now) {
		const set: Record<string, unknown> = { status: "sending" };
		if (from === "draft") {
			set.sendStartedAt = now;
		}
		const result = await NewsletterIssue.updateOne(
			{ _id: issueId, status: from },
			{ $set: set, $unset: { haltReason: 1, lockUntil: 1 } }
		);
		return result.modifiedCount === 1;
	},

	async lockIssue(issueId, now, until) {
		const result = await NewsletterIssue.updateOne(
			{ _id: issueId, status: "sending", ...lockFree(now) },
			{ $set: { lockUntil: until } }
		);
		return result.modifiedCount === 1 ? until : null;
	},

	async releaseIssue(issueId, held) {
		await NewsletterIssue.updateOne(
			{ _id: issueId, lockUntil: held },
			{ $unset: { lockUntil: 1 } }
		);
	},

	async finishIssue(issueId, held, now) {
		const result = await NewsletterIssue.updateOne(
			{ _id: issueId, status: "sending", lockUntil: held },
			{ $set: { status: "sent", sentAt: now }, $unset: { lockUntil: 1 } }
		);
		return result.modifiedCount === 1;
	},

	async haltIssue(issueId, reason) {
		if (!isObjectId(issueId)) {
			return false;
		}
		const result = await NewsletterIssue.updateOne(
			{ _id: issueId, status: "sending" },
			{
				$set: { status: "halted", haltReason: reason },
				$unset: { lockUntil: 1 },
			}
		);
		return result.modifiedCount === 1;
	},

	async setRecipients(issueId, recipients) {
		await NewsletterIssue.updateOne(
			{ _id: issueId },
			{ $set: { "stats.recipients": recipients } }
		);
	},

	countDeliveries: (issueId) => NewsletterDelivery.countDocuments({ issueId }),

	pendingDeliveries: (issueId) =>
		NewsletterDelivery.countDocuments({ issueId, status: "queued" }),

	async markSent(delivery, issueId, input) {
		await settleDelivery(
			delivery.id,
			issueId,
			{
				status: "sent",
				provider: input.provider,
				sentAt: input.now,
				...(input.providerId ? { providerId: input.providerId } : {}),
			},
			"stats.sent"
		);
	},

	async markFailed(delivery, issueId, input) {
		await settleDelivery(
			delivery.id,
			issueId,
			{ status: "failed", provider: input.provider, error: input.error },
			"stats.failed"
		);
	},

	async leaveOutUnanswered(delivery, issueId) {
		await settleDelivery(
			delivery.id,
			issueId,
			{ status: "left-out", error: UNANSWERED_LEFT_OUT_REASON },
			"stats.leftOut"
		);
	},

	async releaseDelivery(deliveryId, outcome) {
		await NewsletterDelivery.updateOne(
			{ _id: deliveryId, status: "queued" },
			outcome === "unanswered"
				? [
						{ $set: { triedAt: { $min: ["$triedAt", "$claimedAt"] } } },
						{ $unset: "claimedAt" },
					]
				: { $unset: { claimedAt: 1 } },
			{ updatePipeline: true }
		);
	},

	async dropDelivery(deliveryId) {
		await NewsletterDelivery.deleteOne({ _id: deliveryId, status: "queued" });
	},

	async resumableIssueIds(now) {
		const rows = await NewsletterIssue.find({
			status: "sending",
			...lockFree(now),
		})
			.sort({ sendStartedAt: 1 })
			.select("_id")
			.lean<{ _id: unknown }[]>();
		return rows.map((row) => String(row._id));
	},

	async testReader(email) {
		const find = async () => {
			const row = await NewsletterSubscriber.findOne({ email })
				.select("_id status unsubscribedAt confirmRefusedAt")
				.lean<{
					_id: unknown;
					confirmRefusedAt?: Date;
					status: SubscriberStatus;
					unsubscribedAt?: Date;
				} | null>();
			return row
				? {
						id: String(row._id),
						left: Boolean(row.unsubscribedAt || row.confirmRefusedAt),
						status: row.status,
					}
				: null;
		};
		const found = await find();
		if (found) {
			return found;
		}
		try {
			// No unsubscribedAt: the address never left the list, it was
			// never on it, so the chart of who left does not count it.
			const created = await NewsletterSubscriber.create({
				email,
				status: "unsubscribed",
				weekly: false,
				daily: false,
				source: "admin",
				sourceDetail: TEST_READER_DETAIL,
			});
			return { id: String(created._id), left: false, status: "unsubscribed" };
		} catch (error) {
			const raced = isDuplicateKeyError(error) ? await find() : null;
			if (!raced) {
				throw error;
			}
			return raced;
		}
	},
};
