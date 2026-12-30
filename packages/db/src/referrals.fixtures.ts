// The people, codes and stores the tests of the referral rules share.
import {
	type MemoryReferralStore,
	memoryReferralStore,
} from "./referral-memory-store";
import { attributeSignup, recordReferredOrderPaid } from "./referrals";

export const REFERRER = "64f0c0ffee0ddba11c0ffee1";
export const FRIEND = "64f0c0ffee0ddba11c0ffee2";
export const OTHER = "64f0c0ffee0ddba11c0ffee3";
export const CODE = "abcd2345";
export const OTHER_CODE = "wxyz6789";
export const NOW = new Date("2026-11-30T08:00:00.000Z");
const DAY = 86_400_000;
export const SECRET = "referral-test-secret";

export const at = (days: number) => new Date(NOW.getTime() + days * DAY);

export function programStore(): MemoryReferralStore {
	const store = memoryReferralStore([
		{
			id: REFERRER,
			email: "ada@example.com",
			name: "Ada",
			createdAt: at(-90),
		},
		{
			id: FRIEND,
			email: "maya@example.com",
			name: "Maya",
			createdAt: NOW,
		},
		{
			id: OTHER,
			email: "noor@example.com",
			name: "Noor",
			createdAt: at(-30),
		},
	]);
	store.codes.push(
		{ userId: REFERRER, code: CODE },
		{ userId: OTHER, code: OTHER_CODE }
	);
	return store;
}

export function attribute(
	store: MemoryReferralStore,
	ref: unknown,
	userId = FRIEND,
	extra: { maxAccountAgeMs?: number; now?: Date } = {}
) {
	return attributeSignup(store, {
		userId,
		ref,
		now: extra.now ?? NOW,
		hashSecret: SECRET,
		signal: { ip: "203.0.113.7", userAgent: "Browser A" },
		maxAccountAgeMs: extra.maxAccountAgeMs,
	});
}

export async function qualifiedStore(
	paidAt = NOW
): Promise<MemoryReferralStore> {
	const store = programStore();
	await attribute(store, CODE);
	await recordReferredOrderPaid(store, {
		userId: FRIEND,
		orderId: "order-1",
		amount: 900,
		paidAt,
		now: paidAt,
	});
	return store;
}
