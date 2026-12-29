import type { SubscriptionAccess } from "@updatenight/config";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type {
	ProDiscordReason,
	ProDiscordState,
} from "@updatenight/types/pro-discord";

/** One member's place, as the routes and the job read it. */
export interface Seat {
	absentAt?: Date | null;
	addedByUs?: boolean | null;
	attempts?: number | null;
	checkedAt?: Date | null;
	discordName?: string | null;
	discordUserId?: string | null;
	endingSince?: Date | null;
	guildId?: string | null;
	memberSince?: Date | null;
	nextCheckAt?: Date | null;
	reason?: ProDiscordReason | null;
	roleGiven?: boolean | null;
	roleId?: string | null;
	sealedToken?: string | null;
	state: ProDiscordState;
	tokenExpiresAt?: Date | null;
	userId: string;
}

/** A change of a place; null removes the field. */
export type SeatPatch = Partial<Omit<Seat, "userId">>;

/**
 * What a write did: `lost` when another server took the place over, `taken`
 * when the Discord account already serves another member.
 */
export type SeatWrite = "lost" | "saved" | "taken";

export interface SeatStore {
	/** Takes the place for one worker, due or not; null while one has it. */
	claim(userId: string, now: Date, leaseUntil: Date): Promise<Seat | null>;
	/** Takes the place that is due the longest; null when none is. */
	claimDue(now: Date, leaseUntil: Date): Promise<Seat | null>;
	counts(now: Date): Promise<{ due: number; joined: number; joining: number }>;
	/** Notes why a sign-in failed; a running or joined place stays as it is. */
	fail(userId: string, reason: ProDiscordReason): Promise<void>;
	find(userId: string): Promise<Seat | null>;
	/** Has the job look at the member's place now, when they have one. */
	markDue(userId: string, now: Date): Promise<void>;
	/** Saves a change and keeps the place, or gives it back with `release`. */
	save(
		userId: string,
		leaseUntil: Date,
		patch: SeatPatch,
		release?: boolean
	): Promise<SeatWrite>;
	/** Remembers the hash of the one-time state of a sign-in. */
	saveSignIn(userId: string, stateHash: string, expiresAt: Date): Promise<void>;
	/** Uses up the member's own sign-in state; false when it is not theirs. */
	takeSignIn(userId: string, stateHash: string, now: Date): Promise<boolean>;
}

const ACTIVE: ProDiscordState[] = ["joining", "joined"];

const db = () => import("@updatenight/db");

/** Splits a change into what is set and what is removed. */
export function seatUpdate(patch: SeatPatch, release: boolean) {
	const $set: Record<string, unknown> = {};
	const $unset: Record<string, 1> = {};
	for (const [field, value] of Object.entries(patch)) {
		if (value === null) {
			$unset[field] = 1;
		} else if (value !== undefined) {
			$set[field] = value;
		}
	}
	if (release) {
		$unset.leaseUntil = 1;
	}
	return {
		...(Object.keys($set).length > 0 && { $set }),
		...(Object.keys($unset).length > 0 && { $unset }),
	};
}

const free = (now: Date) => ({
	$or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
});

export const seatStore: SeatStore = {
	claim: async (userId, now, leaseUntil) => {
		const { ProDiscordSeat } = await db();
		return await ProDiscordSeat.findOneAndUpdate(
			{ userId, ...free(now) },
			{ $set: { leaseUntil } },
			{ new: true }
		).lean<Seat | null>();
	},
	claimDue: async (now, leaseUntil) => {
		const { ProDiscordSeat } = await db();
		return await ProDiscordSeat.findOneAndUpdate(
			{ nextCheckAt: { $lte: now }, ...free(now) },
			{ $set: { leaseUntil } },
			{ new: true, sort: { nextCheckAt: 1 } }
		).lean<Seat | null>();
	},
	counts: async (now) => {
		const { ProDiscordSeat } = await db();
		const [due, joined, joining] = await Promise.all([
			ProDiscordSeat.countDocuments({ nextCheckAt: { $lte: now } }),
			ProDiscordSeat.countDocuments({ state: "joined" }),
			ProDiscordSeat.countDocuments({ state: "joining" }),
		]);
		return { due, joined, joining };
	},
	fail: async (userId, reason) => {
		const { ProDiscordSeat } = await db();
		await ProDiscordSeat.updateOne(
			{ state: { $nin: ACTIVE }, userId },
			{ $set: { reason, state: "failed" } }
		);
	},
	find: async (userId) => {
		const { ProDiscordSeat } = await db();
		return await ProDiscordSeat.findOne({ userId }).lean<Seat | null>();
	},
	markDue: async (userId, now) => {
		const { ProDiscordSeat } = await db();
		await ProDiscordSeat.updateOne(
			{ state: { $in: ACTIVE }, userId },
			{ $set: { nextCheckAt: now } }
		);
	},
	save: async (userId, leaseUntil, patch, release = false) => {
		const { ProDiscordSeat } = await db();
		try {
			const result = await ProDiscordSeat.updateOne(
				{ leaseUntil, userId },
				seatUpdate(patch, release)
			);
			return result.matchedCount > 0 ? "saved" : "lost";
		} catch (error) {
			if (isDuplicateKeyError(error)) {
				return "taken";
			}
			throw error;
		}
	},
	saveSignIn: async (userId, stateHash, expiresAt) => {
		const { ProDiscordSeat } = await db();
		await ProDiscordSeat.updateOne(
			{ userId },
			{
				$set: { stateExpiresAt: expiresAt, stateHash },
				$setOnInsert: { state: "none" },
			},
			{ upsert: true }
		);
	},
	takeSignIn: async (userId, stateHash, now) => {
		const { ProDiscordSeat } = await db();
		const result = await ProDiscordSeat.updateOne(
			{ stateExpiresAt: { $gt: now }, stateHash, userId },
			{ $unset: { stateExpiresAt: 1, stateHash: 1 } }
		);
		return result.matchedCount > 0;
	},
};

/** The member's stored subscription, for the plan rules of the job. */
export async function readSubscription(
	userId: string
): Promise<SubscriptionAccess | null> {
	const { Subscription } = await db();
	return await Subscription.findOne({
		userId,
	}).lean<SubscriptionAccess | null>();
}
