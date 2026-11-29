// The referral program on the server: codes, first-touch attribution and
// the states a referral moves through. Nothing here changes a subscription;
// the payment package does that, behind its own switch.
//
// The rules work on a small store interface, so they are tested without a
// database. `mongoReferralStore` is the store the running server uses.

import { createHmac, randomInt } from "node:crypto";
import {
	normalizeReferralCode,
	normalizeReferralEmail,
	parseReferralCookie,
	REFERRAL_CODE_ALPHABET,
	REFERRAL_CODE_LENGTH,
	REFERRAL_REFUND_WINDOW_DAYS,
	REFERRAL_SAME_DEVICE_WINDOW_HOURS,
	REFERRAL_YEARLY_REWARD_CAP,
	type ReferralRejectedReason,
	type ReferralSource,
	type ReferralStatus,
	referralRewardDueAt,
	referredByValue,
} from "@updatenight/types";
import mongoose from "mongoose";
import { Session, User } from "./models/auth.model.ts";
import { Referral, ReferralCode } from "./models/referral.model.ts";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const YEAR_MS = 365 * DAY_MS;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const CODE_ATTEMPTS = 5;
const DUPLICATE_KEY = 11_000;

/** A new account may still be attributed this long after it was created. */
export const REFERRAL_CLAIM_WINDOW_HOURS = 24;

export interface ReferralCodeRecord {
	code: string;
	userId: string;
}

export interface ReferralRecord {
	code: string;
	createdAt: Date;
	id: string;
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

export interface NewReferral {
	code: string;
	createdAt: Date;
	ipHash?: string;
	referredUserId: string;
	referrerUserId: string;
	rejectedReason?: ReferralRejectedReason;
	source: ReferralSource;
	status: ReferralStatus;
}

/** Fields a state change may write. `null` removes the field. */
export interface ReferralPatch {
	orderId?: string;
	qualifiedAt?: Date;
	rejectedReason?: ReferralRejectedReason;
	rewardedAt?: Date | null;
	status: ReferralStatus;
}

export interface ReferralUser {
	createdAt?: Date;
	email: string;
	id: string;
	name?: string;
	referredBy?: string;
}

/** The address and browser of one sign-in, as the auth tables hold them. */
export interface DeviceSignal {
	ip?: string | null;
	userAgent?: string | null;
}

export interface ReferralListFilter {
	qualifiedBefore?: Date;
	referrerUserId?: string;
	status?: ReferralStatus;
}

export interface CapWindow {
	after: Date;
	excludeId: string;
	upTo: Date;
}

export interface ReferralStore {
	/** Qualified or rewarded referrals of a referrer that were paid in the window. */
	countCapUse(referrerUserId: string, window: CapWindow): Promise<number>;
	findCodeByCode(code: string): Promise<ReferralCodeRecord | null>;
	findCodeByUser(userId: string): Promise<ReferralCodeRecord | null>;
	findReferralById(id: string): Promise<ReferralRecord | null>;
	findReferralByOrder(orderId: string): Promise<ReferralRecord | null>;
	findReferralByReferred(userId: string): Promise<ReferralRecord | null>;
	findUser(userId: string): Promise<ReferralUser | null>;
	/** False when the user already has a code or the code is taken. */
	insertCode(record: ReferralCodeRecord): Promise<boolean>;
	/** False when the referred user already has a referral. */
	insertReferral(record: NewReferral): Promise<boolean>;
	listReferrals(
		filter: ReferralListFilter,
		limit: number
	): Promise<ReferralRecord[]>;
	recentDeviceSignals(userId: string, since: Date): Promise<DeviceSignal[]>;
	/** Writes `referredBy` on a user that has none. Never replaces a value. */
	setReferredBy(userId: string, value: string): Promise<void>;
	/**
	 * Changes a referral only while its status is one of `from`. Gives the
	 * changed referral, or null when it was not in such a state: of two
	 * callers that race, one wins.
	 */
	transition(
		id: string,
		from: readonly ReferralStatus[],
		patch: ReferralPatch
	): Promise<ReferralRecord | null>;
}

/** A random code. The store's unique index decides whether it is free. */
export function generateReferralCode(): string {
	let code = "";
	for (let index = 0; index < REFERRAL_CODE_LENGTH; index++) {
		code += REFERRAL_CODE_ALPHABET.charAt(
			randomInt(REFERRAL_CODE_ALPHABET.length)
		);
	}
	return code;
}

/** The code of a user, created on first request. */
export async function ensureReferralCode(
	store: ReferralStore,
	userId: string,
	generate: () => string = generateReferralCode
): Promise<string> {
	const existing = await store.findCodeByUser(userId);
	if (existing) {
		return existing.code;
	}
	for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
		const code = normalizeReferralCode(generate());
		if (!code) {
			continue;
		}
		if (await store.insertCode({ userId, code })) {
			return code;
		}
		// Either a parallel request gave this user a code, or the code is taken.
		const parallel = await store.findCodeByUser(userId);
		if (parallel) {
			return parallel.code;
		}
	}
	throw new Error("Could not create a referral code");
}

/** True when a referral code exists. The owner is never returned. */
export async function referralCodeExists(
	store: ReferralStore,
	value: unknown
): Promise<boolean> {
	const code = normalizeReferralCode(value);
	return code ? (await store.findCodeByCode(code)) !== null : false;
}

/**
 * A keyed hash of an address, so equal addresses can be compared without
 * storing one. Without a secret nothing is hashed and nothing is stored.
 */
export function hashReferralSignal(
	value: string | null | undefined,
	secret: string | undefined
): string | undefined {
	const text = value?.trim();
	if (!(text && secret)) {
		return;
	}
	return createHmac("sha256", secret)
		.update(`referral:${text}`)
		.digest("hex")
		.slice(0, 32);
}

/** The visitor address a request names, as the other public routes read it. */
export function requestAddress(headers: Headers): string | null {
	const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
	const address = forwarded || headers.get("x-real-ip")?.trim() || "";
	return address ? address.slice(0, 200) : null;
}

function sameDevice(mine: DeviceSignal[], theirs: DeviceSignal[]): boolean {
	return mine.some(
		(a) =>
			Boolean(a.ip && a.userAgent) &&
			theirs.some((b) => b.ip === a.ip && b.userAgent === a.userAgent)
	);
}

export type AttributionIgnored =
	| "already_attributed"
	| "invalid_ref"
	| "own_code"
	| "too_late"
	| "unknown_code"
	| "unknown_user";

export type AttributionResult =
	| { outcome: "ignored"; reason: AttributionIgnored }
	| { outcome: "recorded"; referrerUserId: string }
	| { outcome: "rejected"; reason: ReferralRejectedReason }
	| { outcome: "source_recorded" };

export interface AttributionInput {
	/** Secret for the address hash. */
	hashSecret?: string;
	/** Refuse accounts older than this. Used when attribution runs after sign-up. */
	maxAccountAgeMs?: number;
	now: Date;
	/** The raw `un_ref` cookie text. Untrusted. */
	ref: unknown;
	/** Address and browser of the sign-up request, when the caller saw it. */
	signal?: DeviceSignal;
	/** The new user. Always the id the auth layer vouches for, never a client value. */
	userId: string;
}

/**
 * Records who referred a new user. First touch only: a user that is already
 * attributed keeps what it has. The referrer comes from the code alone, by a
 * lookup on the server; no caller can name a referrer directly.
 *
 * A referral by the same person (the same mailbox, or the same address and
 * browser within 24 hours) is stored as rejected, so it can never be turned
 * into a reward by trying again.
 */
export async function attributeSignup(
	store: ReferralStore,
	input: AttributionInput
): Promise<AttributionResult> {
	const ref = parseReferralCookie(input.ref);
	if (!ref) {
		return { outcome: "ignored", reason: "invalid_ref" };
	}
	const user = await store.findUser(input.userId);
	if (!user) {
		return { outcome: "ignored", reason: "unknown_user" };
	}
	if (user.referredBy || (await store.findReferralByReferred(user.id))) {
		return { outcome: "ignored", reason: "already_attributed" };
	}
	if (input.maxAccountAgeMs !== undefined) {
		const age = user.createdAt
			? input.now.getTime() - user.createdAt.getTime()
			: Number.POSITIVE_INFINITY;
		if (!(age <= input.maxAccountAgeMs)) {
			return { outcome: "ignored", reason: "too_late" };
		}
	}
	if (ref.kind === "badge") {
		// A badge is a traffic source: it is noted on the user and earns nothing.
		await store.setReferredBy(user.id, referredByValue(ref));
		return { outcome: "source_recorded" };
	}
	const owner = await store.findCodeByCode(ref.code);
	const referrer = owner ? await store.findUser(owner.userId) : null;
	if (!referrer) {
		return { outcome: "ignored", reason: "unknown_code" };
	}
	if (referrer.id === user.id) {
		return { outcome: "ignored", reason: "own_code" };
	}

	const since = new Date(
		input.now.getTime() - REFERRAL_SAME_DEVICE_WINDOW_HOURS * HOUR_MS
	);
	const mine = input.signal
		? [input.signal]
		: await store.recentDeviceSignals(user.id, since);
	let rejectedReason: ReferralRejectedReason | undefined;
	const myMailbox = normalizeReferralEmail(user.email);
	if (myMailbox && myMailbox === normalizeReferralEmail(referrer.email)) {
		rejectedReason = "self_referral_email";
	} else if (
		sameDevice(mine, await store.recentDeviceSignals(referrer.id, since))
	) {
		rejectedReason = "self_referral_device";
	}

	const inserted = await store.insertReferral({
		referrerUserId: referrer.id,
		referredUserId: user.id,
		code: ref.code,
		source: ref.source,
		status: rejectedReason ? "rejected" : "pending",
		rejectedReason,
		ipHash: hashReferralSignal(mine[0]?.ip, input.hashSecret),
		createdAt: input.now,
	});
	if (!inserted) {
		return { outcome: "ignored", reason: "already_attributed" };
	}
	await store.setReferredBy(user.id, referredByValue(ref));
	return rejectedReason
		? { outcome: "rejected", reason: rejectedReason }
		: { outcome: "recorded", referrerUserId: referrer.id };
}

/**
 * True while a user was referred by a code and has not paid yet: the state
 * in which the first month of Pro is discounted at checkout.
 */
export async function isReferredAndUnpaid(
	store: ReferralStore,
	userId: string
): Promise<boolean> {
	const referral = await store.findReferralByReferred(userId);
	return referral?.status === "pending" && !referral.orderId;
}

// The cap counts a referral in the 365 days that end with its own payment,
// so it does not depend on when a reward is granted.
function capWindowOf(id: string, qualifiedAt: Date): CapWindow {
	return {
		after: new Date(qualifiedAt.getTime() - YEAR_MS),
		upTo: qualifiedAt,
		excludeId: id,
	};
}

export type PaidOrderResult =
	| { outcome: "ignored" }
	| { outcome: "qualified"; referral: ReferralRecord }
	| { outcome: "rejected"; reason: ReferralRejectedReason };

export interface PaidOrderInput {
	/** What was paid, in the smallest currency unit. */
	amount: number;
	now: Date;
	orderId: string;
	paidAt: Date;
	/** The buyer, from the verified payment event. */
	userId: string;
}

/**
 * Notes the first paid order of a referred user. Callers pass verified
 * payment events only. An order that moved no money (a fully discounted first
 * month) does not qualify; the first order that is really paid does.
 */
export async function recordReferredOrderPaid(
	store: ReferralStore,
	input: PaidOrderInput
): Promise<PaidOrderResult> {
	if (!(input.userId && input.orderId && input.amount > 0)) {
		return { outcome: "ignored" };
	}
	if (!Number.isFinite(input.paidAt.getTime())) {
		return { outcome: "ignored" };
	}
	const referral = await store.findReferralByReferred(input.userId);
	if (referral?.status !== "pending") {
		return { outcome: "ignored" };
	}
	// A payment date in the future would only shorten nothing: it is cut to now.
	const qualifiedAt = new Date(
		Math.min(input.paidAt.getTime(), input.now.getTime())
	);
	const used = await store.countCapUse(
		referral.referrerUserId,
		capWindowOf(referral.id, qualifiedAt)
	);
	if (used >= REFERRAL_YEARLY_REWARD_CAP) {
		const rejected = await store.transition(referral.id, ["pending"], {
			status: "rejected",
			rejectedReason: "yearly_cap",
			orderId: input.orderId,
		});
		return rejected
			? { outcome: "rejected", reason: "yearly_cap" }
			: { outcome: "ignored" };
	}
	const qualified = await store.transition(referral.id, ["pending"], {
		status: "qualified",
		orderId: input.orderId,
		qualifiedAt,
	});
	return qualified
		? { outcome: "qualified", referral: qualified }
		: { outcome: "ignored" };
}

export type RefundResult =
	| { outcome: "after_reward" }
	| { outcome: "ignored" }
	| { outcome: "rejected" };

/**
 * A refund of the order that qualified a referral. Until the reward is
 * granted the referral is rejected. A reward that was already granted stays.
 */
export async function recordReferredOrderRefunded(
	store: ReferralStore,
	orderId: string
): Promise<RefundResult> {
	if (!orderId) {
		return { outcome: "ignored" };
	}
	const referral = await store.findReferralByOrder(orderId);
	if (!referral) {
		return { outcome: "ignored" };
	}
	if (referral.status === "rewarded") {
		return { outcome: "after_reward" };
	}
	const rejected = await store.transition(referral.id, ["qualified"], {
		status: "rejected",
		rejectedReason: "refunded",
	});
	return rejected ? { outcome: "rejected" } : { outcome: "ignored" };
}

export type RewardClaimRefusal =
	| "not_due"
	| "not_found"
	| "not_qualified"
	| "yearly_cap";

export type RewardClaim =
	| { ok: false; reason: RewardClaimRefusal }
	| { ok: true; referral: ReferralRecord };

/**
 * Takes the reward of a qualified referral: checks the 14 day wait and the
 * yearly cap, then marks it rewarded in one step that only one caller can
 * win. The caller applies the free month afterwards and calls
 * `releaseReferralReward` if that fails. Nothing here touches billing.
 */
export async function claimReferralReward(
	store: ReferralStore,
	id: string,
	now: Date
): Promise<RewardClaim> {
	const referral = await store.findReferralById(id);
	if (!referral) {
		return { ok: false, reason: "not_found" };
	}
	if (!(referral.status === "qualified" && referral.qualifiedAt)) {
		return { ok: false, reason: "not_qualified" };
	}
	if (referralRewardDueAt(referral.qualifiedAt).getTime() > now.getTime()) {
		return { ok: false, reason: "not_due" };
	}
	const used = await store.countCapUse(
		referral.referrerUserId,
		capWindowOf(referral.id, referral.qualifiedAt)
	);
	if (used >= REFERRAL_YEARLY_REWARD_CAP) {
		await store.transition(referral.id, ["qualified"], {
			status: "rejected",
			rejectedReason: "yearly_cap",
		});
		return { ok: false, reason: "yearly_cap" };
	}
	const claimed = await store.transition(referral.id, ["qualified"], {
		status: "rewarded",
		rewardedAt: now,
	});
	return claimed
		? { ok: true, referral: claimed }
		: { ok: false, reason: "not_qualified" };
}

/** Puts a claimed reward back when the free month could not be applied. */
export async function releaseReferralReward(
	store: ReferralStore,
	id: string
): Promise<void> {
	await store.transition(id, ["rewarded"], {
		status: "qualified",
		rewardedAt: null,
	});
}

/** An admin rejects a referral that has not been rewarded. */
export async function rejectReferral(
	store: ReferralStore,
	id: string
): Promise<ReferralRecord | null> {
	return await store.transition(id, ["pending", "qualified"], {
		status: "rejected",
		rejectedReason: "admin",
	});
}

/** Qualified referrals whose 14 day wait is over. */
export async function listDueReferrals(
	store: ReferralStore,
	now: Date,
	limit = 100
): Promise<ReferralRecord[]> {
	return await store.listReferrals(
		{
			status: "qualified",
			qualifiedBefore: new Date(
				now.getTime() - REFERRAL_REFUND_WINDOW_DAYS * DAY_MS
			),
		},
		limit
	);
}

// ---------------------------------------------------------------------------
// The store of the running server
// ---------------------------------------------------------------------------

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
