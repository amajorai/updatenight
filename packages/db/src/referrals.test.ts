import { describe, expect, it } from "bun:test";
import { Referral, ReferralCode } from "./models/referral.model";
import {
	type MemoryReferralStore,
	memoryReferralStore,
} from "./referral-memory-store";
import {
	attributeSignup,
	claimReferralReward,
	ensureReferralCode,
	generateReferralCode,
	hashReferralSignal,
	isReferredAndUnpaid,
	listDueReferrals,
	REFERRAL_CLAIM_WINDOW_HOURS,
	recordReferredOrderPaid,
	recordReferredOrderRefunded,
	referralCodeExists,
	rejectReferral,
	releaseReferralReward,
	requestAddress,
} from "./referrals";

const REFERRER = "64f0c0ffee0ddba11c0ffee1";
const FRIEND = "64f0c0ffee0ddba11c0ffee2";
const OTHER = "64f0c0ffee0ddba11c0ffee3";
const CODE = "abcd2345";
const OTHER_CODE = "wxyz6789";
const NOW = new Date("2026-11-30T08:00:00.000Z");
const DAY = 86_400_000;
const SECRET = "referral-test-secret";
const CODE_SHAPE = /^[a-hjkmnp-z2-9]{8}$/;
const HASH_SHAPE = /^[a-f0-9]{32}$/;

const at = (days: number) => new Date(NOW.getTime() + days * DAY);

function programStore(): MemoryReferralStore {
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

function attribute(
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

describe("referral codes", () => {
	it("generates codes of the allowed shape", () => {
		for (let round = 0; round < 50; round++) {
			expect(generateReferralCode()).toMatch(CODE_SHAPE);
		}
	});

	it("creates the code on first request and returns the same one after", async () => {
		const store = memoryReferralStore();
		const first = await ensureReferralCode(store, REFERRER);
		const second = await ensureReferralCode(store, REFERRER);
		expect(first).toMatch(CODE_SHAPE);
		expect(second).toBe(first);
		expect(store.codes).toHaveLength(1);
	});

	it("draws again when a code is taken by another user", async () => {
		const store = programStore();
		const draws = [CODE, OTHER_CODE, "mmmm7777"];
		const code = await ensureReferralCode(
			store,
			FRIEND,
			() => draws.shift() ?? "nnnn8888"
		);
		expect(code).toBe("mmmm7777");
		expect(store.codes.filter((row) => row.code === CODE)).toHaveLength(1);
	});

	it("never stores a malformed code, whatever the generator returns", async () => {
		const store = memoryReferralStore();
		await expect(
			ensureReferralCode(store, REFERRER, () => "../admin")
		).rejects.toThrow("Could not create a referral code");
		expect(store.codes).toHaveLength(0);
	});

	it("tells whether a code exists without naming its owner", async () => {
		const store = programStore();
		expect(await referralCodeExists(store, CODE)).toBe(true);
		expect(await referralCodeExists(store, "zzzz9999")).toBe(false);
		expect(await referralCodeExists(store, { $ne: "" })).toBe(false);
		expect(await referralCodeExists(store, REFERRER)).toBe(false);
	});

	it("keeps one code per user and one user per code in the database", () => {
		const indexes = ReferralCode.schema
			.indexes()
			.map(([keys, options]) => [JSON.stringify(keys), options?.unique]);
		expect(indexes).toContainEqual([JSON.stringify({ userId: 1 }), true]);
		expect(indexes).toContainEqual([JSON.stringify({ code: 1 }), true]);
	});
});

describe("first-touch attribution", () => {
	it("records the referrer of a new user from the cookie", async () => {
		const store = programStore();
		const result = await attribute(store, CODE);
		expect(result).toEqual({ outcome: "recorded", referrerUserId: REFERRER });
		expect(store.referrals).toHaveLength(1);
		expect(store.referrals[0]).toMatchObject({
			referrerUserId: REFERRER,
			referredUserId: FRIEND,
			code: CODE,
			source: "invite",
			status: "pending",
		});
		expect(store.users.get(FRIEND)?.referredBy).toBe(CODE);
	});

	it("keeps the first referrer when a second code arrives later", async () => {
		const store = programStore();
		await attribute(store, CODE);
		const again = await attribute(store, OTHER_CODE);
		expect(again).toEqual({ outcome: "ignored", reason: "already_attributed" });
		expect(store.referrals).toHaveLength(1);
		expect(store.referrals[0]?.referrerUserId).toBe(REFERRER);
		expect(store.users.get(FRIEND)?.referredBy).toBe(CODE);
	});

	it("does not attribute a user whose referredBy is already set", async () => {
		const store = programStore();
		const friend = store.users.get(FRIEND);
		if (friend) {
			friend.referredBy = "badge-harbor-mcp";
		}
		const result = await attribute(store, CODE);
		expect(result).toEqual({
			outcome: "ignored",
			reason: "already_attributed",
		});
		expect(store.referrals).toHaveLength(0);
		expect(store.users.get(FRIEND)?.referredBy).toBe("badge-harbor-mcp");
	});

	it("marks a share link as its source", async () => {
		const store = programStore();
		await attribute(store, `${CODE}.share`);
		expect(store.referrals[0]?.source).toBe("share");
		expect(store.users.get(FRIEND)?.referredBy).toBe(CODE);
	});

	it("notes a badge as traffic source and creates no referral", async () => {
		const store = programStore();
		const result = await attribute(store, "badge-harbor-mcp");
		expect(result).toEqual({ outcome: "source_recorded" });
		expect(store.referrals).toHaveLength(0);
		expect(store.users.get(FRIEND)?.referredBy).toBe("badge-harbor-mcp");
	});

	it("stores a keyed hash of the address and never the address", async () => {
		const store = programStore();
		await attribute(store, CODE);
		const stored = JSON.stringify(store.referrals[0]);
		expect(store.referrals[0]?.ipHash).toMatch(HASH_SHAPE);
		expect(stored).not.toContain("203.0.113.7");
		expect(stored).not.toContain("Browser A");
	});
});

describe("untrusted referral values", () => {
	it("ignores a cookie that is not exactly a code", async () => {
		const store = programStore();
		const values = [
			"",
			"ABCD2345",
			`${CODE} `,
			`${CODE}; admin=1`,
			"abcd234",
			"<script>alert(1)</script>",
			"x".repeat(10_000),
			{ $gt: "" },
			[CODE],
			null,
			undefined,
		];
		for (const value of values) {
			expect(await attribute(store, value)).toEqual({
				outcome: "ignored",
				reason: "invalid_ref",
			});
		}
		expect(store.referrals).toHaveLength(0);
		expect(store.users.get(FRIEND)?.referredBy).toBeUndefined();
	});

	it("does not take a user id as a referrer, only a code", async () => {
		const store = programStore();
		const result = await attribute(store, REFERRER);
		expect(result).toEqual({ outcome: "ignored", reason: "invalid_ref" });
		expect(store.referrals).toHaveLength(0);
	});

	it("ignores a well-formed code that nobody owns", async () => {
		const store = programStore();
		const result = await attribute(store, "zzzz9999");
		expect(result).toEqual({ outcome: "ignored", reason: "unknown_code" });
		expect(store.referrals).toHaveLength(0);
		expect(store.users.get(FRIEND)?.referredBy).toBeUndefined();
	});

	it("ignores a user the auth tables do not know", async () => {
		const store = programStore();
		const result = await attribute(store, CODE, "64f0c0ffee0ddba11c0ffeef");
		expect(result).toEqual({ outcome: "ignored", reason: "unknown_user" });
		expect(store.referrals).toHaveLength(0);
	});

	it("refuses an old account when attribution runs after sign-up", async () => {
		const store = programStore();
		const windowMs = REFERRAL_CLAIM_WINDOW_HOURS * 3_600_000;
		// Noor signed up 30 days ago and may not pick a referrer now.
		const late = await attribute(store, CODE, OTHER, {
			maxAccountAgeMs: windowMs,
		});
		expect(late).toEqual({ outcome: "ignored", reason: "too_late" });
		const fresh = await attribute(store, CODE, FRIEND, {
			maxAccountAgeMs: windowMs,
			now: new Date(NOW.getTime() + windowMs),
		});
		expect(fresh.outcome).toBe("recorded");
		expect(store.referrals).toHaveLength(1);
	});
});

describe("self-referral", () => {
	it("ignores a user who opens their own link", async () => {
		const store = programStore();
		const result = await attribute(store, CODE, REFERRER);
		expect(result).toEqual({ outcome: "ignored", reason: "own_code" });
		expect(store.referrals).toHaveLength(0);
	});

	it("rejects a second account on the same mailbox", async () => {
		const store = programStore();
		const friend = store.users.get(FRIEND);
		if (friend) {
			friend.email = "Ada+second@Example.com";
		}
		const result = await attribute(store, CODE);
		expect(result).toEqual({
			outcome: "rejected",
			reason: "self_referral_email",
		});
		expect(store.referrals[0]).toMatchObject({
			status: "rejected",
			rejectedReason: "self_referral_email",
		});
	});

	it("rejects an account made on the referrer's device within 24 hours", async () => {
		const store = programStore();
		store.signals.set(REFERRER, [
			{
				at: at(-0.5),
				signal: { ip: "203.0.113.7", userAgent: "Browser A" },
			},
		]);
		const result = await attribute(store, CODE);
		expect(result).toEqual({
			outcome: "rejected",
			reason: "self_referral_device",
		});
		expect(store.referrals[0]?.status).toBe("rejected");
	});

	it("accepts the same address with another browser, and an old sign-in", async () => {
		const otherBrowser = programStore();
		otherBrowser.signals.set(REFERRER, [
			{
				at: at(-0.5),
				signal: { ip: "203.0.113.7", userAgent: "Browser B" },
			},
		]);
		expect((await attribute(otherBrowser, CODE)).outcome).toBe("recorded");

		const oldSignIn = programStore();
		oldSignIn.signals.set(REFERRER, [
			{
				at: at(-2),
				signal: { ip: "203.0.113.7", userAgent: "Browser A" },
			},
		]);
		expect((await attribute(oldSignIn, CODE)).outcome).toBe("recorded");
	});

	it("reads the device from the new user's own sign-in when the caller saw no request", async () => {
		const store = programStore();
		const signal = { ip: "198.51.100.4", userAgent: "Browser C" };
		store.signals.set(REFERRER, [{ at: at(-0.1), signal }]);
		store.signals.set(FRIEND, [{ at: NOW, signal }]);
		const result = await attributeSignup(store, {
			userId: FRIEND,
			ref: CODE,
			now: NOW,
			hashSecret: SECRET,
		});
		expect(result).toEqual({
			outcome: "rejected",
			reason: "self_referral_device",
		});
	});

	it("can never be turned into a reward by trying again", async () => {
		const store = programStore();
		const friend = store.users.get(FRIEND);
		if (friend) {
			friend.email = "ada+second@example.com";
		}
		await attribute(store, CODE);
		expect(await attribute(store, OTHER_CODE)).toEqual({
			outcome: "ignored",
			reason: "already_attributed",
		});
		const paid = await recordReferredOrderPaid(store, {
			userId: FRIEND,
			orderId: "order-1",
			amount: 900,
			paidAt: NOW,
			now: NOW,
		});
		expect(paid).toEqual({ outcome: "ignored" });
		expect(store.referrals[0]?.status).toBe("rejected");
	});
});

async function qualifiedStore(paidAt = NOW): Promise<MemoryReferralStore> {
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

describe("the first paid order", () => {
	it("qualifies the referral and keeps the order", async () => {
		const store = await qualifiedStore();
		expect(store.referrals[0]).toMatchObject({
			status: "qualified",
			orderId: "order-1",
			qualifiedAt: NOW,
		});
	});

	it("is only discounted at checkout until it is paid", async () => {
		const store = programStore();
		expect(await isReferredAndUnpaid(store, FRIEND)).toBe(false);
		await attribute(store, CODE);
		expect(await isReferredAndUnpaid(store, FRIEND)).toBe(true);
		expect(await isReferredAndUnpaid(store, OTHER)).toBe(false);
		await recordReferredOrderPaid(store, {
			userId: FRIEND,
			orderId: "order-1",
			amount: 900,
			paidAt: NOW,
			now: NOW,
		});
		expect(await isReferredAndUnpaid(store, FRIEND)).toBe(false);
	});

	it("does not count an order that moved no money", async () => {
		const store = programStore();
		await attribute(store, CODE);
		for (const amount of [0, -100, Number.NaN]) {
			const result = await recordReferredOrderPaid(store, {
				userId: FRIEND,
				orderId: "order-free",
				amount,
				paidAt: NOW,
				now: NOW,
			});
			expect(result).toEqual({ outcome: "ignored" });
		}
		expect(store.referrals[0]).toMatchObject({ status: "pending" });
		expect(store.referrals[0]?.orderId).toBeUndefined();
	});

	it("ignores an order of a user who was not referred", async () => {
		const store = programStore();
		const result = await recordReferredOrderPaid(store, {
			userId: OTHER,
			orderId: "order-9",
			amount: 900,
			paidAt: NOW,
			now: NOW,
		});
		expect(result).toEqual({ outcome: "ignored" });
		expect(store.referrals).toHaveLength(0);
	});

	it("qualifies once: a later order or a redelivery changes nothing", async () => {
		const store = await qualifiedStore();
		for (const orderId of ["order-1", "order-2"]) {
			const again = await recordReferredOrderPaid(store, {
				userId: FRIEND,
				orderId,
				amount: 900,
				paidAt: at(30),
				now: at(30),
			});
			expect(again).toEqual({ outcome: "ignored" });
		}
		expect(store.referrals[0]).toMatchObject({
			orderId: "order-1",
			qualifiedAt: NOW,
		});
	});

	it("does not take a payment date from the future", async () => {
		const store = programStore();
		await attribute(store, CODE);
		await recordReferredOrderPaid(store, {
			userId: FRIEND,
			orderId: "order-1",
			amount: 900,
			paidAt: at(-400),
			now: NOW,
		});
		expect(store.referrals[0]?.qualifiedAt).toEqual(at(-400));

		const future = programStore();
		await attribute(future, CODE);
		await recordReferredOrderPaid(future, {
			userId: FRIEND,
			orderId: "order-1",
			amount: 900,
			paidAt: at(40),
			now: NOW,
		});
		expect(future.referrals[0]?.qualifiedAt).toEqual(NOW);
	});

	it("lets one order qualify one referral only", () => {
		const orderIndex = Referral.schema
			.indexes()
			.find(([keys]) => JSON.stringify(keys) === '{"orderId":1}');
		expect(orderIndex?.[1]?.unique).toBe(true);
		const referredIndex = Referral.schema
			.indexes()
			.find(([keys]) => JSON.stringify(keys) === '{"referredUserId":1}');
		expect(referredIndex?.[1]?.unique).toBe(true);
	});
});

describe("the 14-day refund window", () => {
	it("does not release a reward before day 14", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		expect(await claimReferralReward(store, id, at(13.99))).toEqual({
			ok: false,
			reason: "not_due",
		});
		expect(await listDueReferrals(store, at(13.99))).toHaveLength(0);
		expect(store.referrals[0]?.status).toBe("qualified");
	});

	it("releases it from day 14 on", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		expect(await listDueReferrals(store, at(14))).toHaveLength(1);
		const claim = await claimReferralReward(store, id, at(14));
		expect(claim.ok).toBe(true);
		expect(store.referrals[0]).toMatchObject({
			status: "rewarded",
			rewardedAt: at(14),
		});
	});

	it("rejects the referral when the order is refunded during the wait", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		expect(await recordReferredOrderRefunded(store, "order-1")).toEqual({
			outcome: "rejected",
		});
		expect(store.referrals[0]).toMatchObject({
			status: "rejected",
			rejectedReason: "refunded",
		});
		expect(await claimReferralReward(store, id, at(20))).toEqual({
			ok: false,
			reason: "not_qualified",
		});
		expect(await listDueReferrals(store, at(20))).toHaveLength(0);
	});

	it("rejects a refund that arrives after the wait but before the reward", async () => {
		const store = await qualifiedStore();
		expect(await recordReferredOrderRefunded(store, "order-1")).toEqual({
			outcome: "rejected",
		});
		expect(store.referrals[0]?.status).toBe("rejected");
	});

	it("leaves a reward that was already granted", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		await claimReferralReward(store, id, at(14));
		expect(await recordReferredOrderRefunded(store, "order-1")).toEqual({
			outcome: "after_reward",
		});
		expect(store.referrals[0]?.status).toBe("rewarded");
	});

	it("ignores a refund of an order no referral knows", async () => {
		const store = await qualifiedStore();
		expect(await recordReferredOrderRefunded(store, "order-other")).toEqual({
			outcome: "ignored",
		});
		expect(await recordReferredOrderRefunded(store, "")).toEqual({
			outcome: "ignored",
		});
		expect(store.referrals[0]?.status).toBe("qualified");
	});
});

describe("duplicate rewards", () => {
	it("gives a reward to one of two callers that race", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		const claims = await Promise.all([
			claimReferralReward(store, id, at(15)),
			claimReferralReward(store, id, at(15)),
		]);
		expect(claims.filter((claim) => claim.ok)).toHaveLength(1);
		expect(await claimReferralReward(store, id, at(16))).toEqual({
			ok: false,
			reason: "not_qualified",
		});
	});

	it("puts a claimed reward back when the free month could not be applied", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		await claimReferralReward(store, id, at(15));
		await releaseReferralReward(store, id);
		expect(store.referrals[0]?.status).toBe("qualified");
		expect(store.referrals[0]?.rewardedAt).toBeUndefined();
		expect((await claimReferralReward(store, id, at(15))).ok).toBe(true);
	});

	it("refuses unknown and malformed ids", async () => {
		const store = await qualifiedStore();
		for (const id of ["", "referral-99", "../1", "{}"]) {
			expect(await claimReferralReward(store, id, at(15))).toEqual({
				ok: false,
				reason: "not_found",
			});
		}
	});
});

// Twelve earlier referrals of the same referrer, all paid inside the last
// year, plus the new friend who is still pending.
function storeAtTheCap(count = 12): MemoryReferralStore {
	const store = programStore();
	for (let index = 0; index < count; index++) {
		store.referrals.push({
			id: `earlier-${index}`,
			referrerUserId: REFERRER,
			referredUserId: `earlier-user-${index}`,
			code: CODE,
			source: "invite",
			status: index % 2 === 0 ? "rewarded" : "qualified",
			orderId: `earlier-order-${index}`,
			qualifiedAt: at(-300 + index),
			createdAt: at(-320 + index),
		});
	}
	return store;
}

describe("the yearly cap", () => {
	it("rejects the thirteenth paid referral inside 365 days", async () => {
		const store = storeAtTheCap();
		await attribute(store, CODE);
		const result = await recordReferredOrderPaid(store, {
			userId: FRIEND,
			orderId: "order-13",
			amount: 900,
			paidAt: NOW,
			now: NOW,
		});
		expect(result).toEqual({ outcome: "rejected", reason: "yearly_cap" });
		expect(store.referrals.at(-1)).toMatchObject({
			status: "rejected",
			rejectedReason: "yearly_cap",
		});
	});

	it("accepts the twelfth", async () => {
		const store = storeAtTheCap(11);
		await attribute(store, CODE);
		const result = await recordReferredOrderPaid(store, {
			userId: FRIEND,
			orderId: "order-12",
			amount: 900,
			paidAt: NOW,
			now: NOW,
		});
		expect(result.outcome).toBe("qualified");
	});

	it("counts only the last 365 days and only this referrer", async () => {
		const store = storeAtTheCap();
		// Move one earlier referral out of the window and one to another referrer.
		const first = store.referrals[0];
		const second = store.referrals[1];
		if (first && second) {
			first.qualifiedAt = at(-366);
			second.referrerUserId = OTHER;
		}
		await attribute(store, CODE);
		const result = await recordReferredOrderPaid(store, {
			userId: FRIEND,
			orderId: "order-13",
			amount: 900,
			paidAt: NOW,
			now: NOW,
		});
		expect(result.outcome).toBe("qualified");
	});

	it("does not count rejected or pending referrals", async () => {
		const store = storeAtTheCap();
		const first = store.referrals[0];
		const second = store.referrals[1];
		if (first && second) {
			first.status = "rejected";
			second.status = "pending";
		}
		await attribute(store, CODE);
		const result = await recordReferredOrderPaid(store, {
			userId: FRIEND,
			orderId: "order-13",
			amount: 900,
			paidAt: NOW,
			now: NOW,
		});
		expect(result.outcome).toBe("qualified");
	});

	it("is checked again before a reward is granted", async () => {
		const store = storeAtTheCap();
		store.referrals.push({
			id: "late",
			referrerUserId: REFERRER,
			referredUserId: FRIEND,
			code: CODE,
			source: "invite",
			status: "qualified",
			orderId: "order-late",
			qualifiedAt: at(-20),
			createdAt: at(-25),
		});
		expect(await claimReferralReward(store, "late", NOW)).toEqual({
			ok: false,
			reason: "yearly_cap",
		});
		expect(store.referrals.at(-1)).toMatchObject({
			status: "rejected",
			rejectedReason: "yearly_cap",
		});
	});
});

describe("admin rejection", () => {
	it("rejects a pending or qualified referral", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		expect(await rejectReferral(store, id)).toMatchObject({
			status: "rejected",
			rejectedReason: "admin",
		});
	});

	it("cannot take back a reward that was granted", async () => {
		const store = await qualifiedStore();
		const id = store.referrals[0]?.id ?? "";
		await claimReferralReward(store, id, at(15));
		expect(await rejectReferral(store, id)).toBeNull();
		expect(store.referrals[0]?.status).toBe("rewarded");
	});
});

describe("address handling", () => {
	it("hashes with the secret, the same way every time", () => {
		const first = hashReferralSignal("203.0.113.7", SECRET);
		expect(first).toMatch(HASH_SHAPE);
		expect(hashReferralSignal(" 203.0.113.7 ", SECRET)).toBe(first);
		expect(hashReferralSignal("203.0.113.8", SECRET)).not.toBe(first);
		expect(hashReferralSignal("203.0.113.7", "another-secret")).not.toBe(first);
	});

	it("stores nothing without a secret or an address", () => {
		expect(hashReferralSignal("203.0.113.7", undefined)).toBeUndefined();
		expect(hashReferralSignal("", SECRET)).toBeUndefined();
		expect(hashReferralSignal(null, SECRET)).toBeUndefined();
	});

	it("reads the first forwarded address and caps its length", () => {
		expect(
			requestAddress(
				new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })
			)
		).toBe("203.0.113.7");
		expect(requestAddress(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe(
			"203.0.113.9"
		);
		expect(requestAddress(new Headers())).toBeNull();
		expect(
			requestAddress(new Headers({ "x-forwarded-for": "a".repeat(5000) }))
		).toHaveLength(200);
	});
});
