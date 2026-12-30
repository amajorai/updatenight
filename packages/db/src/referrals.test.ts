import { describe, expect, it } from "bun:test";
import { ReferralCode } from "./models/referral.model";
import { memoryReferralStore } from "./referral-memory-store";
import {
	attributeSignup,
	ensureReferralCode,
	generateReferralCode,
	hashReferralSignal,
	REFERRAL_CLAIM_WINDOW_HOURS,
	recordReferredOrderPaid,
	referralCodeExists,
	requestAddress,
} from "./referrals";
import {
	at,
	attribute,
	CODE,
	FRIEND,
	NOW,
	OTHER,
	OTHER_CODE,
	programStore,
	REFERRER,
	SECRET,
} from "./referrals.fixtures";

const CODE_SHAPE = /^[a-hjkmnp-z2-9]{8}$/;
const HASH_SHAPE = /^[a-f0-9]{32}$/;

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
