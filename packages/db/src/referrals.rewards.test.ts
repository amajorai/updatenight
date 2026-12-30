import { describe, expect, it } from "bun:test";
import { Referral } from "./models/referral.model";
import type { MemoryReferralStore } from "./referral-memory-store";
import {
	claimReferralReward,
	isReferredAndUnpaid,
	listDueReferrals,
	recordReferredOrderPaid,
	recordReferredOrderRefunded,
	rejectReferral,
	releaseReferralReward,
} from "./referrals";
import {
	at,
	attribute,
	CODE,
	FRIEND,
	NOW,
	OTHER,
	programStore,
	qualifiedStore,
	REFERRER,
} from "./referrals.fixtures";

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
