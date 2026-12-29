import "./stand-in.ts";
import { assert, choice, test } from "@anomaly/tear/mbt";
import { TIER_QUOTAS } from "@updatenight/config";
import { memoryReferralStore } from "@updatenight/db/referral-memory-store";
import {
	claimReferralReward,
	type ReferralStore,
	recordReferredOrderPaid,
} from "@updatenight/db/referrals";
import { REFERRAL_YEARLY_REWARD_CAP } from "@updatenight/types";
import { type MemoryDb, memoryHost } from "./memory-db.ts";

/** Two limits that a double request could pass: chat uses and free months. */
const { consumeQuota } = await import("../src/lib/quota.ts");

const ORG = "personal-ada";
const PER_WEEK = TIER_QUOTAS.free.chatPerWeek;

interface ChatAct {
	from: "laptop" | "phone";
}

const chat = memoryHost<ChatAct, { week: number }>({
	act: async (_action, bug, db) => {
		const org = db.rows("organization")[0];
		if (bug === "count-later" && org) {
			const used = Number(org.chatWeekUsed ?? 0);
			const answer = await consumeQuota(ORG, "free", "chat");
			const row = db.rows("organization")[0];
			if (row) {
				row.chatWeekUsed = used;
			}
			return answer.allowed;
		}
		return (await consumeQuota(ORG, "free", "chat")).allowed;
	},
	observe: (db: MemoryDb) => ({
		week: Number(db.rows("organization")[0]?.chatWeekUsed ?? 0),
	}),
	seed: (db) => {
		db.rows("organization").push({ _id: ORG, id: ORG });
	},
});

export const chatQuota = test<
	ChatAct,
	{ allowed: number; asked: number },
	{ chat: typeof chat }
>({
	act: (w, action) => {
		w.hosts.chat.send(action);
	},
	bug: "count-later",
	check: (w) => {
		const { allowed, asked } = w.state;
		assert(allowed <= PER_WEEK, "no more chats than the week has");
		assert(
			allowed === Math.min(asked, PER_WEEK),
			"every chat inside the limit is allowed"
		);
		assert(w.snapshots.chat.week === allowed, "each chat is counted once");
	},
	choices: () => [
		choice<ChatAct>({ from: "laptop" }),
		choice<ChatAct>({ from: "phone" }),
	],
	concurrency: 2,
	hosts: { chat },
	id: "chat-quota",
	maxSteps: 8,
	reply: (w, _sent, reply) => {
		w.state.asked += 1;
		w.state.allowed += reply === true ? 1 : 0;
	},
	state: () => ({ allowed: 0, asked: 0 }),
});

const DAY = 86_400_000;
const PAID = Date.parse("2026-01-05T12:00:00Z");
const LATER = new Date(PAID + 30 * DAY);
const FRIENDS = ["ben", "cleo", "dan"];
const PAY_STEPS = 3;

// Two moments for each friend, in opposite orders, so payments reach us out
// of order. No two are the same: of two friends who paid in the very same
// millisecond, each would count the other and both would be turned away.
const paidTimes = (friend: string) => {
	const later = FRIENDS.indexOf(friend) * 1000;
	return [PAID + later, PAID + 10_000 - later];
};

type RewardAct =
	| { at: number; friend: string; op: "pay" }
	| { friend: string; op: "reward" };

interface Reward {
	friend: string;
	reason: string | null;
	status: string;
}

const stores = new WeakMap<MemoryDb, ReturnType<typeof memoryReferralStore>>();

// The memory store answers at once; here each call waits for its turn.
function takingTurns(db: MemoryDb, store: ReferralStore): ReferralStore {
	return new Proxy(store, {
		get: (target, name) => {
			const member = Reflect.get(target, name) as unknown;
			return typeof member === "function"
				? (...input: unknown[]) =>
						db.call(`referrals.${String(name)}`, () => member(...input))
				: member;
		},
	});
}

const rewards = memoryHost<RewardAct, Reward[]>({
	act: async (action, bug, db) => {
		const memory = stores.get(db);
		if (!memory) {
			throw new Error("no store");
		}
		const store = takingTurns(db, memory);
		if (bug === "no-cap") {
			store.countCapUse = async () => 0;
		}
		if (action.op === "pay") {
			const paid = await recordReferredOrderPaid(store, {
				amount: 1900,
				now: LATER,
				orderId: `order-${action.friend}`,
				paidAt: new Date(action.at),
				userId: action.friend,
			});
			return paid.outcome;
		}
		const row = memory.referrals.find(
			(r) => r.referredUserId === action.friend
		);
		return (await claimReferralReward(store, row?.id ?? "", LATER)).ok;
	},
	observe: (db) =>
		(stores.get(db)?.referrals ?? [])
			.filter((row) => FRIENDS.includes(row.referredUserId))
			.map((row) => ({
				friend: row.referredUserId,
				reason: row.rejectedReason ?? null,
				status: row.status,
			})),
	seed: (db) => {
		const store = memoryReferralStore();
		stores.set(db, store);
		for (let n = 1; n < REFERRAL_YEARLY_REWARD_CAP; n += 1) {
			store.referrals.push({
				code: "ada",
				createdAt: new Date(PAID - 60 * DAY),
				id: `old-${n}`,
				qualifiedAt: new Date(PAID - 50 * DAY),
				referredUserId: `old-${n}`,
				referrerUserId: "ada",
				rewardedAt: new Date(PAID - 30 * DAY),
				source: "share",
				status: "rewarded",
			});
		}
		for (const friend of FRIENDS) {
			store.referrals.push({
				code: "ada",
				createdAt: new Date(PAID - DAY),
				id: `new-${friend}`,
				referredUserId: friend,
				referrerUserId: "ada",
				source: "share",
				status: "pending",
			});
		}
	},
});

export const referralCap = test<
	RewardAct,
	undefined,
	{ rewards: typeof rewards }
>({
	act: (w, action) => {
		w.hosts.rewards.send(action);
	},
	bug: "no-cap",
	check: (w) => {
		const rows = w.snapshots.rewards;
		const count = (status: string) =>
			rows.filter((row) => row.status === status).length;
		assert(count("rewarded") <= 1, "no more free months than the yearly cap");
		assert(
			!rows.some((row) => row.reason === "yearly_cap") ||
				count("rewarded") + count("qualified") >= 1,
			"a friend is turned away only when the year is full"
		);
	},
	// Payments first: a reward waits 14 days, and a payment event does not
	// arrive that late.
	choices: (w) => {
		const pending = w.snapshots.rewards.filter(
			({ status }) => status === "pending"
		);
		if (w.step < PAY_STEPS && pending.length > 0) {
			return pending.flatMap(({ friend }) =>
				paidTimes(friend).map((at) =>
					choice<RewardAct>({ at, friend, op: "pay" })
				)
			);
		}
		return FRIENDS.map((friend) => choice<RewardAct>({ friend, op: "reward" }));
	},
	concurrency: 2,
	hosts: { rewards },
	id: "referral-cap",
	maxSteps: 8,
});
