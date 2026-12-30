import { beforeEach, describe, expect, it, mock } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
	VISITOR_ADDRESS_SECRET_ENV,
} from "@updatenight/config/visitor-address";

const referralRules = await import("@updatenight/db/referrals");
const { memoryReferralStore } = await import(
	"@updatenight/db/referral-memory-store"
);

const REFERRER = "64f0c0ffee0ddba11c0ffee1";
const NEW_USER = "64f0c0ffee0ddba11c0ffee2";
const OTHER = "64f0c0ffee0ddba11c0ffee3";
const CODE = "abcd2345";
const OTHER_CODE = "wxyz6789";
const NOW = new Date("2026-11-30T08:00:00.000Z");

let store = memoryReferralStore();
let storeOpened = 0;

// The sign-up hook reaches the database only through these two names.
mock.module("@updatenight/db", () => ({
	...referralRules,
	mongoReferralStore: () => {
		storeOpened += 1;
		return store;
	},
}));

const { readCookie, recordSignupReferral, requestHeadersOf } = await import(
	"./referral-signup"
);

const signupHeaders = (cookie: string, extra: Record<string, string> = {}) =>
	new Headers({
		cookie,
		"user-agent": "Browser A",
		"x-forwarded-for": "203.0.113.7",
		...extra,
	});

beforeEach(() => {
	store = memoryReferralStore([
		{ id: REFERRER, email: "ada@example.com", createdAt: new Date(0) },
		{ id: NEW_USER, email: "maya@example.com", createdAt: NOW },
		{ id: OTHER, email: "noor@example.com", createdAt: new Date(0) },
	]);
	store.codes.push(
		{ userId: REFERRER, code: CODE },
		{ userId: OTHER, code: OTHER_CODE }
	);
	storeOpened = 0;
});

describe("reading the referral cookie", () => {
	it("finds the cookie among others", () => {
		const headers = new Headers({
			cookie: `theme=dark; un_ref=${CODE}; session=abc`,
		});
		expect(readCookie(headers, "un_ref")).toBe(CODE);
	});

	it("does not take a cookie whose name only contains the name", () => {
		const headers = new Headers({
			cookie: `xun_ref=${OTHER_CODE}; un_ref2=${OTHER_CODE}; un_ref_x=1`,
		});
		expect(readCookie(headers, "un_ref")).toBeNull();
	});

	it("gives null without a header and for an oversized one", () => {
		expect(readCookie(null, "un_ref")).toBeNull();
		expect(readCookie(new Headers(), "un_ref")).toBeNull();
		const huge = new Headers({
			cookie: `un_ref=${CODE}; pad=${"x".repeat(9000)}`,
		});
		expect(readCookie(huge, "un_ref")).toBeNull();
	});

	it("finds the request headers of a sign-up, or none", () => {
		const headers = new Headers({ cookie: `un_ref=${CODE}` });
		expect(requestHeadersOf({ headers })).toBe(headers);
		expect(requestHeadersOf({ request: { headers } })).toBe(headers);
		expect(requestHeadersOf(null)).toBeNull();
		expect(requestHeadersOf(undefined)).toBeNull();
		expect(requestHeadersOf({ headers: { cookie: "un_ref=x" } })).toBeNull();
	});
});

describe("attribution at sign-up", () => {
	it("opens no database for a sign-up without the cookie", async () => {
		await recordSignupReferral(NEW_USER, null, NOW);
		await recordSignupReferral(NEW_USER, new Headers(), NOW);
		await recordSignupReferral(NEW_USER, signupHeaders("theme=dark"), NOW);
		expect(storeOpened).toBe(0);
		expect(store.referrals).toHaveLength(0);
	});

	it("records the owner of the code as the referrer of the new user", async () => {
		await recordSignupReferral(
			NEW_USER,
			signupHeaders(`theme=dark; un_ref=${CODE}`),
			NOW
		);
		expect(store.referrals).toHaveLength(1);
		expect(store.referrals[0]).toMatchObject({
			referrerUserId: REFERRER,
			referredUserId: NEW_USER,
			code: CODE,
			status: "pending",
		});
		expect(store.users.get(NEW_USER)?.referredBy).toBe(CODE);
	});

	it("never takes a referrer id from the request", async () => {
		const headers = signupHeaders(`un_ref=${REFERRER}; referrer=${REFERRER}`, {
			"x-referrer-id": REFERRER,
			"x-referred-by": REFERRER,
		});
		await recordSignupReferral(NEW_USER, headers, NOW);
		expect(store.referrals).toHaveLength(0);
		expect(store.users.get(NEW_USER)?.referredBy).toBeUndefined();
	});

	it("records nothing for a cookie that is not a code", async () => {
		const values = [
			"ABCD2345",
			"abcd2345%0d%0aSet-Cookie:x=1",
			"<script>",
			"abcd234",
			'{"$ne":""}',
		];
		for (const value of values) {
			await recordSignupReferral(
				NEW_USER,
				signupHeaders(`un_ref=${value}`),
				NOW
			);
		}
		expect(store.referrals).toHaveLength(0);
		expect(store.users.get(NEW_USER)?.referredBy).toBeUndefined();
	});

	it("keeps the first referrer when a later request carries another code", async () => {
		await recordSignupReferral(NEW_USER, signupHeaders(`un_ref=${CODE}`), NOW);
		await recordSignupReferral(
			NEW_USER,
			signupHeaders(`un_ref=${OTHER_CODE}`),
			NOW
		);
		expect(store.referrals).toHaveLength(1);
		expect(store.referrals[0]?.referrerUserId).toBe(REFERRER);
		expect(store.users.get(NEW_USER)?.referredBy).toBe(CODE);
	});

	it("rejects a sign-up from the referrer's own browser and address", async () => {
		store.signals.set(REFERRER, [
			{
				at: new Date(NOW.getTime() - 3_600_000),
				signal: { ip: "203.0.113.7", userAgent: "Browser A" },
			},
		]);
		await recordSignupReferral(NEW_USER, signupHeaders(`un_ref=${CODE}`), NOW);
		expect(store.referrals[0]).toMatchObject({
			status: "rejected",
			rejectedReason: "self_referral_device",
		});
	});

	it("takes the address the web server signed over the one a request names", async () => {
		const env = savedEnv(VISITOR_ADDRESS_SECRET_ENV);
		setEnv(
			VISITOR_ADDRESS_SECRET_ENV,
			"test-only-visitor-address-secret-000000"
		);
		try {
			store.signals.set(REFERRER, [
				{
					at: new Date(NOW.getTime() - 3_600_000),
					signal: { ip: "198.51.100.4", userAgent: "Browser A" },
				},
			]);
			const signed = signVisitorAddress(
				new Headers({ "cf-connecting-ip": "198.51.100.4" })
			);
			await recordSignupReferral(
				NEW_USER,
				signupHeaders(`un_ref=${CODE}`, {
					[VISITOR_ADDRESS_HEADER]: signed ?? "",
				}),
				NOW
			);
			expect(store.referrals[0]?.rejectedReason).toBe("self_referral_device");
		} finally {
			env.restore();
		}
	});

	it("stores a hash of the address and not the address", async () => {
		await recordSignupReferral(NEW_USER, signupHeaders(`un_ref=${CODE}`), NOW);
		const stored = JSON.stringify(store.referrals[0]);
		expect(stored).not.toContain("203.0.113.7");
		expect(stored).not.toContain("Browser A");
	});
});
