// The small store interface the referral rules work on, and the records it
// holds.

import type {
	ReferralRejectedReason,
	ReferralSource,
	ReferralStatus,
} from "@updatenight/types";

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
