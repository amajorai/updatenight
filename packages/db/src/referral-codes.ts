// Referral codes: making one, and telling whether one exists.

import { randomInt } from "node:crypto";
import {
	normalizeReferralCode,
	REFERRAL_CODE_ALPHABET,
	REFERRAL_CODE_LENGTH,
} from "@updatenight/types";
import type { ReferralStore } from "./referral-store.ts";

const CODE_ATTEMPTS = 5;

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
