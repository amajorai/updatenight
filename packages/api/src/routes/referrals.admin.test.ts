import { beforeEach, describe, expect, it } from "bun:test";
import {
	ADMIN,
	app,
	auditEntries,
	CODE,
	DAY,
	FRIEND,
	grantReferralReward,
	post,
	REFERRAL_ID,
	REFERRER,
	resetReferralRoutes,
	signIn,
	store,
	stubs,
} from "./referrals.fixtures.ts";

beforeEach(resetReferralRoutes);

function seedQualified(status: "qualified" | "rewarded" = "qualified") {
	store.referrals.push({
		id: REFERRAL_ID,
		referrerUserId: REFERRER,
		referredUserId: FRIEND,
		code: CODE,
		source: "invite",
		status,
		orderId: "order-1",
		qualifiedAt: new Date(Date.now() - 20 * DAY),
		createdAt: new Date(Date.now() - 30 * DAY),
	});
}

describe("admin referral routes", () => {
	it("are closed to visitors and to ordinary users", async () => {
		seedQualified();
		const calls = [
			() => app.request("/admin/referrals"),
			() => post(`/admin/referrals/${REFERRAL_ID}/approve`, {}),
			() => post(`/admin/referrals/${REFERRAL_ID}/reject`, {}),
		];
		for (const call of calls) {
			expect((await call()).status).toBe(401);
		}
		signIn(REFERRER, "user");
		for (const call of calls) {
			expect((await call()).status).toBe(403);
		}
		signIn(REFERRER, "editor");
		for (const call of calls) {
			expect((await call()).status).toBe(403);
		}
		expect(grantReferralReward).not.toHaveBeenCalled();
		expect(store.referrals[0]?.status).toBe("qualified");
		expect(auditEntries).toHaveLength(0);
	});

	it("lists referrals with both accounts for an admin", async () => {
		seedQualified();
		signIn(ADMIN, "admin");
		const response = await app.request("/admin/referrals?status=qualified");
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			due: number;
			items: Record<string, unknown>[];
			rewardsEnabled: boolean;
		};
		expect(body.rewardsEnabled).toBe(false);
		expect(body.due).toBe(1);
		expect(body.items).toHaveLength(1);
		expect(body.items[0]).toMatchObject({
			id: REFERRAL_ID,
			status: "qualified",
			referrer: { id: REFERRER, email: "ada@example.com" },
			referred: { id: FRIEND, email: "maya.lin@example.com" },
			orderId: "order-1",
		});
		const none = await app.request("/admin/referrals?status=rewarded");
		expect(((await none.json()) as { items: unknown[] }).items).toEqual([]);
		const bad = await app.request("/admin/referrals?status=paid");
		expect(bad.status).toBe(400);
	});

	it("grants nothing while the switch is off", async () => {
		seedQualified();
		signIn(ADMIN, "admin");
		for (const body of [{}, { byHand: true }]) {
			const response = await post(
				`/admin/referrals/${REFERRAL_ID}/approve`,
				body
			);
			expect(response.status).toBe(409);
			expect(await response.json()).toMatchObject({ reason: "disabled" });
		}
		expect(store.referrals[0]?.status).toBe("qualified");
		expect(auditEntries).toHaveLength(0);
	});

	it("grants through the switched function and writes an audit entry", async () => {
		seedQualified();
		stubs.rewardsOn = true;
		signIn(ADMIN, "admin");
		const response = await post(`/admin/referrals/${REFERRAL_ID}/approve`, {});
		expect(response.status).toBe(200);
		expect(grantReferralReward).toHaveBeenCalledTimes(1);
		expect(grantReferralReward.mock.calls[0]).toEqual([
			REFERRAL_ID,
			{ byHand: false },
		]);
		expect(auditEntries).toEqual([
			{
				actorId: ADMIN,
				action: "referral.reward",
				targetId: REFERRAL_ID,
				meta: { byHand: false },
			},
		]);
	});

	it("refuses malformed ids and unknown fields before anything runs", async () => {
		stubs.rewardsOn = true;
		signIn(ADMIN, "admin");
		const badId = await post("/admin/referrals/not-an-id/approve", {});
		expect(badId.status).toBe(404);
		const extra = await post(`/admin/referrals/${REFERRAL_ID}/approve`, {
			referrerUserId: ADMIN,
		});
		expect(extra.status).toBe(400);
		const rejectBadId = await post("/admin/referrals/not-an-id/reject", {});
		expect(rejectBadId.status).toBe(404);
		expect(grantReferralReward).not.toHaveBeenCalled();
		expect(auditEntries).toHaveLength(0);
	});

	it("rejects a qualified referral and never a rewarded one", async () => {
		seedQualified();
		signIn(ADMIN, "admin");
		const response = await post(`/admin/referrals/${REFERRAL_ID}/reject`, {});
		expect(response.status).toBe(200);
		expect(store.referrals[0]).toMatchObject({
			status: "rejected",
			rejectedReason: "admin",
		});
		expect(auditEntries).toHaveLength(1);

		store.referrals.length = 0;
		seedQualified("rewarded");
		const again = await post(`/admin/referrals/${REFERRAL_ID}/reject`, {});
		expect(again.status).toBe(409);
		expect(store.referrals[0]?.status).toBe("rewarded");
		expect(auditEntries).toHaveLength(1);
	});
});
