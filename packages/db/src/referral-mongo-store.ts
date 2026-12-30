// The store of the running server: the referral store on MongoDB.

import {
	REFERRAL_YEARLY_REWARD_CAP,
	type ReferralRejectedReason,
	type ReferralSource,
	type ReferralStatus,
} from "@updatenight/types";
import mongoose from "mongoose";
import { Session, User } from "./models/auth.model.ts";
import { Referral, ReferralCode } from "./models/referral.model.ts";
import type {
	ReferralCodeRecord,
	ReferralPatch,
	ReferralRecord,
	ReferralStore,
} from "./referral-store.ts";

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const DUPLICATE_KEY = 11_000;

interface StoredReferral {
	_id: unknown;
	code: string;
	createdAt?: Date;
	ipHash?: string;
	orderId?: string;
	qualifiedAt?: Date;
	referredUserId: string;
	referrerUserId: string;
	rejectedReason?: ReferralRejectedReason;
	rewardedAt?: Date;
	source: ReferralSource;
	status: ReferralStatus;
}

function toRecord(row: StoredReferral): ReferralRecord {
	return {
		id: String(row._id),
		referrerUserId: row.referrerUserId,
		referredUserId: row.referredUserId,
		code: row.code,
		source: row.source,
		status: row.status,
		orderId: row.orderId ?? undefined,
		qualifiedAt: row.qualifiedAt ?? undefined,
		rewardedAt: row.rewardedAt ?? undefined,
		rejectedReason: row.rejectedReason ?? undefined,
		ipHash: row.ipHash ?? undefined,
		createdAt: row.createdAt ?? new Date(0),
	};
}

function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === DUPLICATE_KEY;
}

// The auth tables hold user ids as ObjectId. A lookup matches both forms, so
// it does not depend on how a row was written.
function idForms(id: string): unknown[] {
	return OBJECT_ID.test(id) ? [id, new mongoose.Types.ObjectId(id)] : [id];
}

// The database update of a state change.
function updateOf(patch: ReferralPatch): Record<string, unknown> {
	const set: Record<string, unknown> = { status: patch.status };
	for (const key of ["orderId", "qualifiedAt", "rejectedReason"] as const) {
		if (patch[key] !== undefined) {
			set[key] = patch[key];
		}
	}
	if (patch.rewardedAt === null) {
		return { $set: set, $unset: { rewardedAt: "" } };
	}
	if (patch.rewardedAt !== undefined) {
		set.rewardedAt = patch.rewardedAt;
	}
	return { $set: set };
}

async function connected(): Promise<void> {
	const { connectMongo } = await import("./index.ts");
	await connectMongo();
}

/** The referral store on MongoDB. */
export function mongoReferralStore(): ReferralStore {
	return {
		async countCapUse(referrerUserId, window) {
			await connected();
			const others = await Referral.find(
				{
					referrerUserId,
					status: { $in: ["qualified", "rewarded"] },
					qualifiedAt: { $gt: window.after, $lte: window.upTo },
				},
				{ _id: 1 }
			)
				.limit(REFERRAL_YEARLY_REWARD_CAP + 2)
				.lean<{ _id: unknown }[]>();
			return others.filter((row) => String(row._id) !== window.excludeId)
				.length;
		},
		async findCodeByCode(code) {
			await connected();
			const row = await ReferralCode.findOne({
				code,
			}).lean<ReferralCodeRecord | null>();
			return row ? { userId: String(row.userId), code: row.code } : null;
		},
		async findCodeByUser(userId) {
			await connected();
			const row = await ReferralCode.findOne({
				userId,
			}).lean<ReferralCodeRecord | null>();
			return row ? { userId: String(row.userId), code: row.code } : null;
		},
		async findReferralById(id) {
			if (!OBJECT_ID.test(id)) {
				return null;
			}
			await connected();
			const row = await Referral.findById(id).lean<StoredReferral | null>();
			return row ? toRecord(row) : null;
		},
		async findReferralByOrder(orderId) {
			await connected();
			const row = await Referral.findOne({
				orderId,
			}).lean<StoredReferral | null>();
			return row ? toRecord(row) : null;
		},
		async findReferralByReferred(userId) {
			await connected();
			const row = await Referral.findOne({
				referredUserId: userId,
			}).lean<StoredReferral | null>();
			return row ? toRecord(row) : null;
		},
		async findUser(userId) {
			if (!OBJECT_ID.test(userId)) {
				return null;
			}
			await connected();
			const row = await User.findById(userId).lean<{
				_id: unknown;
				createdAt?: Date;
				email?: string;
				name?: string;
				referredBy?: string;
			} | null>();
			if (!row?.email) {
				return null;
			}
			return {
				id: String(row._id),
				email: row.email,
				name: row.name,
				createdAt: row.createdAt,
				referredBy:
					typeof row.referredBy === "string" ? row.referredBy : undefined,
			};
		},
		async insertCode(record) {
			await connected();
			try {
				await ReferralCode.create(record);
				return true;
			} catch (error) {
				if (isDuplicateKey(error)) {
					return false;
				}
				throw error;
			}
		},
		async insertReferral(record) {
			await connected();
			try {
				await Referral.create(record);
				return true;
			} catch (error) {
				if (isDuplicateKey(error)) {
					return false;
				}
				throw error;
			}
		},
		async listReferrals(filter, limit) {
			await connected();
			const query: Record<string, unknown> = {};
			if (filter.referrerUserId) {
				query.referrerUserId = filter.referrerUserId;
			}
			if (filter.status) {
				query.status = filter.status;
			}
			if (filter.qualifiedBefore) {
				query.qualifiedAt = { $lte: filter.qualifiedBefore };
			}
			const rows = await Referral.find(query)
				.sort({ createdAt: -1 })
				.limit(limit)
				.lean<StoredReferral[]>();
			return rows.map(toRecord);
		},
		async recentDeviceSignals(userId, since) {
			await connected();
			const filter = {
				userId: { $in: idForms(userId) },
				updatedAt: { $gte: since },
			};
			// The session table is read as it is stored, whatever the id type.
			const rows = await Session.collection
				.find(filter as never, {
					projection: { ipAddress: 1, userAgent: 1 },
				})
				.limit(50)
				.toArray();
			return rows.map((row) => ({
				ip: typeof row.ipAddress === "string" ? row.ipAddress : null,
				userAgent: typeof row.userAgent === "string" ? row.userAgent : null,
			}));
		},
		async setReferredBy(userId, value) {
			if (!OBJECT_ID.test(userId)) {
				return;
			}
			await connected();
			// The filter makes the first value final: a user that has one is not
			// matched. The field is not part of the auth schema, hence `strict`.
			await User.updateOne(
				{ _id: userId, referredBy: { $exists: false } },
				{ $set: { referredBy: value } },
				{ strict: false, strictQuery: false }
			);
		},
		async transition(id, from, patch) {
			if (!OBJECT_ID.test(id)) {
				return null;
			}
			await connected();
			try {
				const row = await Referral.findOneAndUpdate(
					{ _id: id, status: { $in: [...from] } },
					updateOf(patch),
					{ new: true }
				).lean<StoredReferral | null>();
				return row ? toRecord(row) : null;
			} catch (error) {
				// The order already qualified another referral.
				if (isDuplicateKey(error)) {
					return null;
				}
				throw error;
			}
		},
	};
}
