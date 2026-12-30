import { beforeEach, describe, expect, it } from "bun:test";
import {
	CODE,
	FRIEND,
	OLD_USER,
	post,
	REFERRER,
	resetReferralRoutes,
	signIn,
	store,
	stubs,
	WEB_ORIGIN,
} from "./referrals.fixtures.ts";

beforeEach(resetReferralRoutes);

describe("POST /referrals/claim", () => {
	it("needs a signed-in user", async () => {
		const response = await post("/referrals/claim", { ref: CODE });
		expect(response.status).toBe(401);
		expect(store.referrals).toHaveLength(0);
	});

	it("refuses a cookie request from another origin", async () => {
		signIn(FRIEND);
		const response = await post(
			"/referrals/claim",
			{ ref: CODE },
			{ cookie: "session=abc", origin: "https://evil.example" }
		);
		expect(response.status).toBe(403);
		expect(store.referrals).toHaveLength(0);
	});

	it("records the code's owner as referrer of the session user", async () => {
		signIn(FRIEND);
		const response = await post(
			"/referrals/claim",
			{ ref: CODE },
			{ cookie: "session=abc", origin: WEB_ORIGIN }
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(1);
		expect(store.referrals[0]).toMatchObject({
			referrerUserId: REFERRER,
			referredUserId: FRIEND,
			status: "pending",
		});
	});

	it("has no field for a referrer or another user", async () => {
		signIn(FRIEND);
		const bodies = [
			{ ref: CODE, referrerUserId: OLD_USER },
			{ ref: CODE, userId: OLD_USER },
			{ ref: CODE, referredUserId: OLD_USER },
			{ referrerUserId: REFERRER },
			{ ref: { $ne: "" } },
			{ ref: "x".repeat(97) },
			{},
		];
		for (const body of bodies) {
			const response = await post("/referrals/claim", body);
			expect(response.status).toBe(400);
		}
		expect(store.referrals).toHaveLength(0);
	});

	it("does not take a user id as a ref", async () => {
		signIn(FRIEND);
		const response = await post("/referrals/claim", { ref: REFERRER });
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("ignores an account that is older than a day", async () => {
		signIn(OLD_USER);
		const response = await post("/referrals/claim", { ref: CODE });
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("ignores a user's own code", async () => {
		const self = store.users.get(REFERRER);
		if (self) {
			self.createdAt = new Date();
		}
		signIn(REFERRER);
		const response = await post("/referrals/claim", { ref: CODE });
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("gives the same answer for a code nobody owns", async () => {
		signIn(FRIEND);
		const response = await post("/referrals/claim", { ref: "zzzz9999" });
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(store.referrals).toHaveLength(0);
	});

	it("is rate limited per account", async () => {
		signIn(FRIEND);
		stubs.budgetOpen = false;
		const response = await post("/referrals/claim", { ref: CODE });
		expect(response.status).toBe(429);
		expect(store.referrals).toHaveLength(0);
	});
});
