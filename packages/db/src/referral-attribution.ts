// First-touch attribution: who referred a new user, and the check that it is
// not the same person.

import { createHmac } from "node:crypto";
import {
	normalizeReferralEmail,
	parseReferralCookie,
	REFERRAL_SAME_DEVICE_WINDOW_HOURS,
	type ReferralRejectedReason,
	referredByValue,
} from "@updatenight/types";
import type { DeviceSignal, ReferralStore } from "./referral-store.ts";

const HOUR_MS = 60 * 60 * 1000;

/** A new account may still be attributed this long after it was created. */
export const REFERRAL_CLAIM_WINDOW_HOURS = 24;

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
