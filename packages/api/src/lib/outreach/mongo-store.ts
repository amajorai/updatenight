/**
 * The Mongo OutreachStore behind the server. Every rule (caps, checks,
 * suppression, auto-pause) lives in the scraper's outreach runners; this
 * file only reads and writes rows.
 */

import { isObjectId } from "@updatenight/db/object-id";
import { normalizeEmail } from "@updatenight/scraper/outreach/address";
import {
	initialOutreachState,
	UNTRIED,
} from "@updatenight/scraper/outreach/memory-store";
import type {
	InboxReply,
	MessageCountFilter,
	NewInboxReply,
	NewTarget,
	OutreachStore,
	SuppressionEntry,
	TargetPatch,
} from "@updatenight/scraper/outreach/store";
import type {
	OutreachMessageRecord,
	OutreachState,
	OutreachTarget,
} from "@updatenight/scraper/outreach/types";
import { connectedDb } from "../connected-db.ts";
import { domainUrlPattern } from "./domain.ts";

const STATE_KEY = "outreach";
const STATE_FIELDS = Object.keys(
	initialOutreachState()
) as (keyof OutreachState)[];
const OPEN_STATUSES = ["queued", "contacted"];
const NOT_HUMAN = ["bounce", "out-of-office"];

// biome-ignore lint/suspicious/noExplicitAny: lean Mongo rows are untyped.
type Row = Record<string, any>;

function id(row: Row): string {
	return String(row._id);
}

function dateOrNull(value: unknown): Date | null {
	return value instanceof Date ? value : null;
}

export function targetFromRow(row: Row): OutreachTarget {
	return {
		askedAt: dateOrNull(row.askedAt),
		category: row.category ?? null,
		categoryUrl: row.categoryUrl ?? null,
		checkFailedAt: dateOrNull(row.checkFailedAt),
		checkFailedDays: row.checkFailedDays ?? 0,
		company: row.company ?? null,
		contactPurpose: row.contactPurpose,
		country: row.country ?? null,
		createdAt: row.createdAt,
		domain: row.domain,
		email: row.email,
		emailHash: row.emailHash,
		emailMasked: row.emailMasked,
		emailReadAt: row.emailReadAt,
		emailSourceText: row.emailSourceText,
		emailSourceUrl: row.emailSourceUrl,
		entryId: row.entryId ?? null,
		extra: (row.extra as Record<string, string> | undefined) ?? {},
		firstProviderId: row.firstProviderId ?? null,
		firstSentAt: dateOrNull(row.firstSentAt),
		followUpSentAt: dateOrNull(row.followUpSentAt),
		foundVia: row.foundVia,
		greeting: row.greeting,
		id: id(row),
		listingUrl: row.listingUrl ?? null,
		origin: row.origin,
		project: row.project,
		region: row.region,
		rejectReason: row.rejectReason ?? null,
		segment: row.segment,
		status: row.status,
		timezone: row.timezone ?? null,
		views30d: typeof row.views30d === "number" ? row.views30d : null,
	};
}

export function messageFromRow(row: Row): OutreachMessageRecord {
	return {
		domain: row.domain,
		id: id(row),
		kind: row.kind,
		mailId: row.mailId ?? null,
		providerId: row.providerId ?? null,
		segment: row.segment,
		sentAt: row.sentAt,
		sentBy: row.sentBy ?? null,
		status: row.status,
		subject: row.subject,
		targetId: row.targetId,
		templateId: row.templateId,
		toHash: row.toHash,
		toMasked: row.toMasked,
	};
}

export function replyFromRow(row: Row): InboxReply {
	return {
		actions: row.actions ?? [],
		answeredAt: dateOrNull(row.answeredAt),
		answeredWith: row.answeredWith ?? null,
		category: row.category,
		fromHash: row.fromHash,
		fromMasked: row.fromMasked,
		handled: Boolean(row.handled),
		handledBy: row.handledBy ?? null,
		heldTargetIds: row.heldTargetIds ?? [],
		id: id(row),
		inboundId: row.inboundId,
		messageIdHeader: row.messageIdHeader ?? null,
		needsPerson: Boolean(row.needsPerson),
		receivedAt: row.receivedAt,
		references: row.references ?? null,
		subject: row.subject ?? "",
		targetId: row.targetId ?? null,
		text: row.text ?? "",
	};
}

/** Replies that nobody has handled and that hold a follow-up. */
export const HOLDING_REPLIES = {
	"heldTargetIds.0": { $exists: true },
	handled: false,
};

function stateFromRow(row: Row | null): OutreachState {
	const state = initialOutreachState();
	if (!row) {
		return state;
	}
	const picked: Row = {};
	for (const field of STATE_FIELDS) {
		if (row[field] !== undefined) {
			picked[field] = row[field];
		}
	}
	return {
		...state,
		...picked,
		segmentLive: { ...state.segmentLive, ...(row.segmentLive ?? {}) },
		excludedDomains: row.excludedDomains ?? [],
	} as OutreachState;
}

function messageQuery(filter: MessageCountFilter): Row {
	const query: Row = { sentAt: { $gte: filter.since } };
	if (filter.kinds) {
		query.kind = { $in: filter.kinds };
	}
	if (filter.statuses) {
		query.status = { $in: filter.statuses };
	}
	if (filter.segment) {
		query.segment = filter.segment;
	}
	return query;
}

export async function mongoOutreachStore(): Promise<OutreachStore> {
	const db = await connectedDb();
	const {
		Brand,
		BrandClaim,
		MerchantContact,
		OutreachEvent,
		OutreachMessage,
		OutreachReply,
		OutreachState: StateModel,
		OutreachSuppression,
		OutreachTarget: TargetModel,
		User,
	} = db;

	async function ensureState(): Promise<void> {
		await StateModel.updateOne(
			{ key: STATE_KEY },
			{ $setOnInsert: { key: STATE_KEY } },
			{ upsert: true }
		);
	}

	return {
		async acquireLease(owner, until, now) {
			await ensureState();
			const result = await StateModel.updateOne(
				{
					key: STATE_KEY,
					$or: [
						{ leaseOwner: null },
						{ leaseOwner: owner },
						{ leaseUntil: { $lte: now } },
					],
				},
				{ $set: { leaseOwner: owner, leaseUntil: until } }
			);
			return result.matchedCount > 0;
		},
		async addSuppression(entry: SuppressionEntry) {
			await OutreachSuppression.updateOne(
				{ kind: entry.kind, key: entry.key },
				{ $setOnInsert: { ...entry, at: new Date() } },
				{ upsert: true }
			);
		},
		countAngryRepliesSince(since) {
			return OutreachReply.countDocuments({
				category: "angry",
				receivedAt: { $gte: since },
			});
		},
		countMessages(filter) {
			return OutreachMessage.countDocuments(messageQuery(filter));
		},
		async domainContactedSince(domain, since) {
			const found = await OutreachMessage.exists({
				domain,
				kind: "first",
				sentAt: { $gte: since },
			});
			return Boolean(found);
		},
		async domainClaimed(domain) {
			const brands = (await Brand.find(
				{ website: { $regex: domainUrlPattern(domain) } },
				{ _id: 1, orgId: 1 }
			)
				.limit(50)
				.lean()) as Row[];
			if (brands.some((brand) => Boolean(brand.orgId))) {
				return true;
			}
			if (brands.length === 0) {
				return false;
			}
			const claim = await BrandClaim.exists({
				brandId: { $in: brands.map((brand) => brand._id) },
				status: "approved",
			});
			return Boolean(claim);
		},
		async domainQueued(domain) {
			return Boolean(await TargetModel.exists({ domain, status: "queued" }));
		},
		async findReplyByInboundId(inboundId) {
			const row = (await OutreachReply.findOne({
				inboundId,
			}).lean()) as Row | null;
			return row ? replyFromRow(row) : null;
		},
		async findTargetByHash(emailHash) {
			const row = (await TargetModel.findOne({
				emailHash,
			}).lean()) as Row | null;
			return row ? targetFromRow(row) : null;
		},
		async findMessageByProviderId(providerId) {
			const row = (await OutreachMessage.findOne({
				providerId,
			}).lean()) as Row | null;
			return row ? messageFromRow(row) : null;
		},
		async findMessagesByMailIds(mailIds, limit) {
			const rows = (await OutreachMessage.find({ mailId: { $in: mailIds } })
				.sort({ sentAt: -1 })
				.limit(limit)
				.lean()) as Row[];
			return rows.map(messageFromRow);
		},
		async findMessagesBySubject(subject, limit) {
			const rows = (await OutreachMessage.find({
				subject,
				kind: { $in: ["first", "followup"] },
			})
				.sort({ sentAt: -1 })
				.limit(limit)
				.lean()) as Row[];
			return rows.map(messageFromRow);
		},
		async getReply(replyId) {
			if (!isObjectId(replyId)) {
				return null;
			}
			const row = (await OutreachReply.findById(replyId).lean()) as Row | null;
			return row ? replyFromRow(row) : null;
		},
		async hasHumanReply(targetId) {
			const found = await OutreachReply.exists({
				targetId,
				category: { $nin: NOT_HUMAN },
			});
			return Boolean(found);
		},
		async heldTargetIds() {
			const held = await OutreachReply.distinct(
				"heldTargetIds",
				HOLDING_REPLIES
			);
			return held.map(String).filter(isObjectId);
		},
		async getState() {
			const row = (await StateModel.findOne({
				key: STATE_KEY,
			}).lean()) as Row | null;
			return stateFromRow(row);
		},
		async getTarget(targetId) {
			if (!isObjectId(targetId)) {
				return null;
			}
			const row = (await TargetModel.findById(targetId).lean()) as Row | null;
			return row ? targetFromRow(row) : null;
		},
		async insertMessage(message) {
			const row = await OutreachMessage.create(message);
			return messageFromRow(row.toObject() as Row);
		},
		async insertReply(reply: NewInboxReply) {
			const row = await OutreachReply.create(reply);
			return replyFromRow(row.toObject() as Row);
		},
		async insertTarget(target: NewTarget) {
			const row = await TargetModel.create(target);
			return targetFromRow(row.toObject() as Row);
		},
		async isMember(email) {
			const normalized = normalizeEmail(email);
			const found = await User.exists({
				email: { $in: [...new Set([email, normalized])] },
			});
			return Boolean(found);
		},
		async isSuppressed(emailHash, domain) {
			const found = await OutreachSuppression.exists({
				$or: [
					{ kind: "address", key: emailHash },
					{ kind: "domain", key: domain },
				],
			});
			return Boolean(found);
		},
		async latestOutbound(limit) {
			const rows = (await OutreachMessage.find({
				kind: { $in: ["first", "followup"] },
			})
				.sort({ sentAt: -1 })
				.limit(limit)
				.lean()) as Row[];
			return rows.map(messageFromRow);
		},
		async latestMessageTo(toHash) {
			const row = (await OutreachMessage.findOne({
				toHash,
				kind: { $in: ["first", "followup"] },
			})
				.sort({ sentAt: -1 })
				.lean()) as Row | null;
			return row ? messageFromRow(row) : null;
		},
		async listFollowUpsDue(sentBefore, limit, except = []) {
			const rows = (await TargetModel.find({
				status: "contacted",
				followUpSentAt: null,
				firstSentAt: { $ne: null, $lte: sentBefore },
				...(except.length > 0 ? { _id: { $nin: except } } : {}),
			})
				.sort({ firstSentAt: 1 })
				.limit(limit)
				.lean()) as Row[];
			return rows.map(targetFromRow);
		},
		async listQueued(limit) {
			const rows = (await TargetModel.find({ status: "queued" })
				.sort({ checkFailedAt: 1, createdAt: 1 })
				.limit(limit)
				.lean()) as Row[];
			return rows.map(targetFromRow);
		},
		async logEvent(type, detail, actorId = null) {
			await OutreachEvent.create({
				at: new Date(),
				type,
				detail,
				actorId: actorId ?? null,
			});
		},
		async optOutShared(email) {
			const normalized = normalizeEmail(email);
			await MerchantContact.updateMany(
				{
					email: { $in: [...new Set([email, normalized])] },
					optedOut: { $ne: true },
				},
				{ $set: { optedOut: true, optedOutAt: new Date() } }
			);
		},
		async releaseLease(owner) {
			await StateModel.updateOne(
				{ key: STATE_KEY, leaseOwner: owner },
				{ $set: { leaseOwner: null, leaseUntil: null } }
			);
		},
		async replaceTarget(targetId, target) {
			const row = (await TargetModel.findByIdAndUpdate(
				targetId,
				{
					$set: {
						...target,
						...UNTRIED,
						firstProviderId: null,
						firstSentAt: null,
						followUpSentAt: null,
					},
				},
				{ new: true }
			).lean()) as Row | null;
			if (!row) {
				throw new Error("Outreach target not found");
			}
			return targetFromRow(row);
		},
		async stopTargets(match) {
			const or: Row[] = [];
			if (match.emailHash) {
				or.push({ emailHash: match.emailHash });
			}
			if (match.domain) {
				or.push({ domain: match.domain });
			}
			if (or.length === 0) {
				return 0;
			}
			const result = await TargetModel.updateMany(
				{ $or: or, status: { $in: OPEN_STATUSES } },
				{ $set: { status: "stopped" } }
			);
			return result.modifiedCount;
		},
		async updateMessage(messageId, patch) {
			await OutreachMessage.updateOne({ _id: messageId }, { $set: patch });
		},
		async updateReply(replyId, patch) {
			await OutreachReply.updateOne({ _id: replyId }, { $set: patch });
		},
		async updateState(patch) {
			const row = (await StateModel.findOneAndUpdate(
				{ key: STATE_KEY },
				{ $set: patch, $setOnInsert: { key: STATE_KEY } },
				{ upsert: true, new: true }
			).lean()) as Row | null;
			return stateFromRow(row);
		},
		async updateTarget(targetId, patch: TargetPatch) {
			await TargetModel.updateOne({ _id: targetId }, { $set: patch });
		},
	};
}
