import { zValidator } from "@hono/zod-validator";
import type { ReferralRecord, ReferralStore } from "@updatenight/db";
import {
	maskReferralLabel,
	normalizeReferralCode,
	REFERRAL_STATUSES,
	REFERRAL_YEARLY_REWARD_CAP,
	type ReferralStatus,
	referralRewardDueAt,
} from "@updatenight/types";
import { Hono } from "hono";
import { z } from "zod";
import {
	admitReferralClaim,
	admitReferralVisit,
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import {
	requireRoleMiddleware,
	requireUserMiddleware,
} from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const HOUR_MS = 3_600_000;
const YEAR_MS = 365 * 24 * HOUR_MS;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
// Rows a referrer's page shows, and rows that are read for its counts.
const FRIENDS_SHOWN = 50;
const FRIENDS_COUNTED = 500;
const ADMIN_LIST_LIMIT = 200;

const referrals = new Hono<AppEnv>();

// Public: tells the invite route (`/r/<code>` of the web app) whether a code
// exists, so the cookie is only set for a real one. The answer is yes or no,
// never who owns the code. Lookups are limited per address and per day.
referrals.get("/resolve/:code", async (c) => {
	c.header("Cache-Control", "no-store");
	const code = normalizeReferralCode(c.req.param("code"));
	if (!code) {
		// A malformed code costs no lookup and no budget.
		return c.json({ valid: false });
	}
	try {
		await admitReferralVisit(publicWriteIdentity(c.req.raw.headers));
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: "Too many requests" }, 429);
		}
		throw error;
	}
	const { mongoReferralStore, referralCodeExists } = await import(
		"@updatenight/db"
	);
	return c.json({
		valid: await referralCodeExists(mongoReferralStore(), code),
	});
});

// Public: whether the discount for referred users is set up, so the web app
// tells an invited visitor about it only when checkout will apply it. A yes
// or no from the server's settings: no lookup, no id, nothing about a user.
referrals.get("/offer", async (c) => {
	const { referralDiscountReady } = await import("@updatenight/payments");
	c.header("Cache-Control", "no-store");
	return c.json({ discount: referralDiscountReady() });
});

referrals.use("*", requireUserMiddleware());

// Reasons a referrer may see. The self-referral reasons stay with the admins.
const SHOWN_REASONS = new Set(["refunded", "yearly_cap"]);

async function friendRow(store: ReferralStore, row: ReferralRecord) {
	const friend = await store.findUser(row.referredUserId);
	return {
		id: row.id,
		// Two letters and dots. No name, address or user id leaves the server.
		label: maskReferralLabel(friend?.name, friend?.email),
		status: row.status,
		joinedAt: row.createdAt.toISOString(),
		paidAt: row.qualifiedAt?.toISOString(),
		rewardDueAt:
			row.status === "qualified" && row.qualifiedAt
				? referralRewardDueAt(row.qualifiedAt).toISOString()
				: undefined,
		rewardedAt: row.rewardedAt?.toISOString(),
		reason:
			row.rejectedReason && SHOWN_REASONS.has(row.rejectedReason)
				? row.rejectedReason
				: undefined,
	};
}

function countByStatus(rows: ReferralRecord[]): Record<ReferralStatus, number> {
	const counts: Record<ReferralStatus, number> = {
		pending: 0,
		qualified: 0,
		rewarded: 0,
		rejected: 0,
	};
	for (const row of rows) {
		counts[row.status] += 1;
	}
	return counts;
}

// The signed-in user's code (made on first request), counts and friends.
referrals.get("/me", async (c) => {
	const user = c.get("user") as { id: string };
	const { ensureReferralCode, mongoReferralStore } = await import(
		"@updatenight/db"
	);
	const { referralDiscountReady, referralRewardsOn } = await import(
		"@updatenight/payments"
	);
	const store = mongoReferralStore();
	const code = await ensureReferralCode(store, user.id);
	const rows = await store.listReferrals(
		{ referrerUserId: user.id },
		FRIENDS_COUNTED
	);
	const friends = await Promise.all(
		rows.slice(0, FRIENDS_SHOWN).map((row) => friendRow(store, row))
	);
	const yearAgo = Date.now() - YEAR_MS;
	c.header("Cache-Control", "no-store");
	return c.json({
		code,
		cap: REFERRAL_YEARLY_REWARD_CAP,
		rewardsEnabled: referralRewardsOn(),
		discountReady: referralDiscountReady(),
		counts: countByStatus(rows),
		// Free months of the last 365 days, the window of the yearly cap.
		earnedThisYear: rows.filter(
			(row) =>
				row.status === "rewarded" &&
				row.rewardedAt !== undefined &&
				row.rewardedAt.getTime() > yearAgo
		).length,
		friends,
	});
});

// The signed-in user's own code and nothing else (made on first request), for
// the `ref` of the share links that user makes. No list is read.
referrals.get("/code", async (c) => {
	const user = c.get("user") as { id: string };
	const { ensureReferralCode, mongoReferralStore } = await import(
		"@updatenight/db"
	);
	c.header("Cache-Control", "no-store");
	return c.json({
		code: await ensureReferralCode(mongoReferralStore(), user.id),
	});
});

// Only the cookie text is read. There is no field for a referrer: the
// referrer is looked up from the code, and the new user is the session's.
const claimInput = z.object({ ref: z.string().min(1).max(96) }).strict();

// Attribution for a new account whose sign-up request did not carry the
// cookie (the cookie lives on the web host). The web server reads its own
// HttpOnly cookie and passes the text on. The rules are the ones of sign-up:
// first touch only, no self-referral, and only for an account that is at
// most a day old.
referrals.post("/claim", zValidator("json", claimInput), async (c) => {
	const user = c.get("user") as { id: string };
	try {
		await admitReferralClaim(user.id);
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: "Too many requests" }, 429);
		}
		throw error;
	}
	const { attributeSignup, mongoReferralStore, REFERRAL_CLAIM_WINDOW_HOURS } =
		await import("@updatenight/db");
	await attributeSignup(mongoReferralStore(), {
		userId: user.id,
		ref: c.req.valid("json").ref,
		now: new Date(),
		hashSecret: process.env.BETTER_AUTH_SECRET,
		maxAccountAgeMs: REFERRAL_CLAIM_WINDOW_HOURS * HOUR_MS,
	});
	// The same answer whatever happened, so it tells nothing about a code.
	return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const adminReferrals = new Hono<AppEnv>();

adminReferrals.use("*", requireRoleMiddleware("admin"));

async function adminRow(
	store: ReferralStore,
	row: ReferralRecord,
	sameAddress: number
) {
	const [referrer, referred] = await Promise.all([
		store.findUser(row.referrerUserId),
		store.findUser(row.referredUserId),
	]);
	return {
		id: row.id,
		code: row.code,
		source: row.source,
		status: row.status,
		referrer: { id: row.referrerUserId, email: referrer?.email ?? null },
		referred: { id: row.referredUserId, email: referred?.email ?? null },
		orderId: row.orderId,
		createdAt: row.createdAt.toISOString(),
		qualifiedAt: row.qualifiedAt?.toISOString(),
		rewardDueAt: row.qualifiedAt
			? referralRewardDueAt(row.qualifiedAt).toISOString()
			: undefined,
		rewardedAt: row.rewardedAt?.toISOString(),
		rejectedReason: row.rejectedReason,
		// Other listed referrals of the same referrer from the same address.
		sameAddress,
	};
}

const listQuery = z.object({ status: z.enum(REFERRAL_STATUSES).optional() });

adminReferrals.get("/", zValidator("query", listQuery), async (c) => {
	const { connectMongo, mongoReferralStore } = await import("@updatenight/db");
	const { referralRewardsOn } = await import("@updatenight/payments");
	await connectMongo();
	const store = mongoReferralStore();
	const rows = await store.listReferrals(
		{ status: c.req.valid("query").status },
		ADMIN_LIST_LIMIT
	);
	const addressUse = new Map<string, number>();
	const addressKey = (row: ReferralRecord) =>
		row.ipHash ? `${row.referrerUserId}:${row.ipHash}` : null;
	for (const row of rows) {
		const key = addressKey(row);
		if (key) {
			addressUse.set(key, (addressUse.get(key) ?? 0) + 1);
		}
	}
	const now = Date.now();
	const items = await Promise.all(
		rows.map((row) => {
			const key = addressKey(row);
			return adminRow(store, row, key ? (addressUse.get(key) ?? 1) - 1 : 0);
		})
	);
	return c.json({
		rewardsEnabled: referralRewardsOn(),
		due: rows.filter(
			(row) =>
				row.status === "qualified" &&
				row.qualifiedAt !== undefined &&
				referralRewardDueAt(row.qualifiedAt).getTime() <= now
		).length,
		items,
	});
});

async function audit(
	actorId: string,
	action: string,
	targetId: string,
	meta: Record<string, unknown>
): Promise<void> {
	const { AuditLog } = await import("@updatenight/db");
	await AuditLog.create({ actorId, action, targetId, meta });
}

const GRANT_REFUSALS: Record<string, { error: string; status: 404 | 409 }> = {
	disabled: {
		error:
			"Rewards are switched off. Nothing is granted until REFERRAL_REWARDS_ENABLED is true.",
		status: 409,
	},
	needs_manual: {
		error:
			"This referrer pays through Polar or holds Lifetime. Add the month in Polar, then mark the referral as granted by hand.",
		status: 409,
	},
	not_due: { error: "The 14 day wait is not over yet.", status: 409 },
	not_found: { error: "Not found", status: 404 },
	not_qualified: {
		error: "Only a qualified referral can be rewarded.",
		status: 409,
	},
	yearly_cap: {
		error: "The referrer reached the yearly cap. The referral is rejected.",
		status: 409,
	},
};

const approveInput = z.object({ byHand: z.boolean().optional() }).strict();

// Grants the free month of one referral, through the same switched function
// as the cron job. While the switch is off this answers 409 and nothing
// changes.
adminReferrals.post(
	"/:id/approve",
	zValidator("json", approveInput),
	async (c) => {
		const id = c.req.param("id");
		if (!OBJECT_ID.test(id)) {
			return c.json({ error: "Not found" }, 404);
		}
		const user = c.get("user") as { id: string };
		const byHand = c.req.valid("json").byHand === true;
		const { grantReferralReward } = await import("@updatenight/payments");
		const result = await grantReferralReward(id, { byHand });
		if (!result.ok) {
			const refusal = GRANT_REFUSALS[result.reason];
			return c.json(
				{ error: refusal?.error ?? "Not granted", reason: result.reason },
				refusal?.status ?? 409
			);
		}
		await audit(user.id, "referral.reward", id, { byHand });
		return c.json({ ok: true });
	}
);

adminReferrals.post("/:id/reject", async (c) => {
	const id = c.req.param("id");
	if (!OBJECT_ID.test(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const user = c.get("user") as { id: string };
	const { mongoReferralStore, rejectReferral } = await import(
		"@updatenight/db"
	);
	const rejected = await rejectReferral(mongoReferralStore(), id);
	if (!rejected) {
		return c.json(
			{ error: "Only a pending or qualified referral can be rejected." },
			409
		);
	}
	await audit(user.id, "referral.reject", id, {});
	return c.json({ ok: true });
});

export { adminReferrals, referrals };
