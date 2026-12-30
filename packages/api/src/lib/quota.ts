import { createHash } from "node:crypto";
import { getTier } from "@updatenight/billing";
import {
	QUOTA_WINDOW_HOURS,
	type TierQuota,
	tierQuota,
} from "@updatenight/config";
import { client } from "@updatenight/db";

export type QuotaType = "search" | "chat";

interface AuthUserRecord {
	_id: string;
	personalOrgId?: string;
}

interface AuthMemberRecord {
	_id: string;
	createdAt?: Date;
	id: string;
	organizationId: string;
	role: string;
	updatedAt?: Date;
	userId: string;
}

interface OrganizationRecord {
	_id: string;
	chatWeekReset?: string;
	chatWeekUsed?: number;
	chatWindowStart?: string;
	chatWindowUsed?: number;
	createdAt?: Date;
	id: string;
	isPersonal?: boolean;
	name?: string;
	searchWeekReset?: string;
	searchWeekUsed?: number;
	searchWindowStart?: string;
	searchWindowUsed?: number;
	slug?: string;
	updatedAt?: Date;
}

const DAY_MS = 86_400_000;
const WINDOW_MS = QUOTA_WINDOW_HOURS * 3_600_000;

// Weeks are counted in blocks of seven UTC days from the start of the year;
// the first block is one day short and the last ends with the year. The key
// is stored next to the counter, so its form must not change.
export function weekWindow(now: Date): { endsAt: Date; key: string } {
	const year = now.getUTCFullYear();
	const jan1 = Date.UTC(year, 0, 1);
	const dayIndex = Math.floor((now.getTime() - jan1) / DAY_MS);
	const weekNum = Math.ceil((dayIndex + 2) / 7);
	const endsAt = Math.min(
		jan1 + (weekNum * 7 - 1) * DAY_MS,
		Date.UTC(year + 1, 0, 1)
	);
	return {
		endsAt: new Date(endsAt),
		key: `${year}-W${weekNum.toString().padStart(2, "0")}`,
	};
}

export async function getOrCreatePersonalOrg(
	userId: string,
	userName: string | null | undefined,
	userEmail: string
): Promise<string> {
	const db = client.db();
	const users = db.collection<AuthUserRecord>("user");
	const membersCollection = db.collection<AuthMemberRecord>("member");
	const organizations = db.collection<OrganizationRecord>("organization");

	// The stored id is trusted only when it names a personal organization the
	// user is a member of. Anything else (an id of somebody else's
	// organization, a team, an organization that is gone) falls through to the
	// user's own personal organization below, and the stored value is then
	// replaced by that one.
	const user = await users.findOne({ _id: userId });
	const storedOrgId = user?.personalOrgId;
	if (typeof storedOrgId === "string" && storedOrgId !== "") {
		const [organization, membership] = await Promise.all([
			organizations.findOne({ id: storedOrgId, isPersonal: true }),
			membersCollection.findOne({ userId, organizationId: storedOrgId }),
		]);
		if (organization && membership) {
			return storedOrgId;
		}
	}

	const members = await membersCollection.find({ userId }).toArray();
	if (members.length > 0) {
		const orgIds = members.map((member) => member.organizationId);
		const existing = await organizations.findOne({
			id: { $in: orgIds },
			isPersonal: true,
		});
		if (existing) {
			await users.updateOne(
				{ _id: userId },
				{ $set: { personalOrgId: existing.id } }
			);
			return existing.id;
		}
	}

	const orgId = `personal-${createHash("sha256").update(userId).digest("hex")}`;
	const now = new Date();
	const displayName = userName ?? userEmail.split("@")[0];
	const slug = `personal-${userId.slice(0, 8).toLowerCase()}`;

	// Deterministic ids plus upserts keep concurrent first use from creating
	// duplicate personal organizations or memberships.
	await organizations.updateOne(
		{ _id: orgId },
		{
			$setOnInsert: {
				id: orgId,
				name: displayName,
				slug,
				isPersonal: true,
				searchWindowStart: "",
				searchWindowUsed: 0,
				searchWeekUsed: 0,
				searchWeekReset: "",
				chatWindowStart: "",
				chatWindowUsed: 0,
				chatWeekUsed: 0,
				chatWeekReset: "",
				createdAt: now,
				updatedAt: now,
			},
		},
		{ upsert: true }
	);
	await membersCollection.updateOne(
		{ _id: orgId },
		{
			$setOnInsert: {
				id: orgId,
				userId,
				organizationId: orgId,
				role: "owner",
				createdAt: now,
				updatedAt: now,
			},
		},
		{ upsert: true }
	);

	await users.updateOne({ _id: userId }, { $set: { personalOrgId: orgId } });

	return orgId;
}

/**
 * The plan of a user right now. This is the billing package's resolution, so
 * search, chat, the library and billing all agree, and an ended period or an
 * expired pack is the free plan.
 */
export function getUserTier(userId: string): Promise<string> {
	return getTier(userId);
}

interface QuotaFields {
	weekReset: string;
	weekUsed: string;
	windowStart: string;
	windowUsed: string;
}

const QUOTA_FIELDS: Record<QuotaType, QuotaFields> = {
	search: {
		windowStart: "searchWindowStart",
		windowUsed: "searchWindowUsed",
		weekUsed: "searchWeekUsed",
		weekReset: "searchWeekReset",
	},
	chat: {
		windowStart: "chatWindowStart",
		windowUsed: "chatWindowUsed",
		weekUsed: "chatWeekUsed",
		weekReset: "chatWeekReset",
	},
};

// The daily and the weekly limit of one kind of use. null means that limit
// does not apply to the plan.
function limitsFor(
	limits: TierQuota,
	type: QuotaType
): { perDay: number | null; perWeek: number | null } {
	return type === "search"
		? { perDay: limits.searchPerDay, perWeek: null }
		: { perDay: limits.chatPerDay, perWeek: limits.chatPerWeek };
}

function validLimit(value: number | null): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export type QuotaDecision =
	| { allowed: true }
	| {
			allowed: false;
			reason: "daily_limit" | "weekly_limit";
			retryAfterSeconds: number;
	  };

function secondsUntil(time: number, now: number): number {
	return Math.max(1, Math.ceil((time - now) / 1000));
}

// Why a refused request was refused and when it is worth trying again. This
// is read after the atomic check and is only used for the wording of the
// answer.
async function refusal(
	orgId: string,
	fields: QuotaFields,
	perWeek: number | null,
	now: Date
): Promise<QuotaDecision> {
	const org = await client.db().collection("organization").findOne({
		id: orgId,
	});
	const week = weekWindow(now);
	const weekUsed =
		org?.[fields.weekReset] === week.key
			? Number(org?.[fields.weekUsed] ?? 0)
			: 0;
	if (validLimit(perWeek) && weekUsed >= perWeek) {
		return {
			allowed: false,
			reason: "weekly_limit",
			retryAfterSeconds: secondsUntil(week.endsAt.getTime(), now.getTime()),
		};
	}
	const start = Date.parse(String(org?.[fields.windowStart] ?? ""));
	const resetsAt = Number.isFinite(start)
		? start + WINDOW_MS
		: now.getTime() + WINDOW_MS;
	return {
		allowed: false,
		reason: "daily_limit",
		retryAfterSeconds: secondsUntil(resetsAt, now.getTime()),
	};
}

/**
 * Checks the daily and the weekly limit of a plan and counts one use, in one
 * atomic write. A plan name that is not known gets the free limits.
 */
export async function consumeQuota(
	orgId: string,
	tier: string,
	type: QuotaType
): Promise<QuotaDecision> {
	const { perDay, perWeek } = limitsFor(tierQuota(tier), type);
	const fields = QUOTA_FIELDS[type];
	const now = new Date();
	const week = weekWindow(now);

	const storedStart = {
		$convert: {
			input: `$${fields.windowStart}`,
			to: "date",
			onError: null,
			onNull: null,
		},
	};
	const expired = {
		$lte: [
			{ $ifNull: [storedStart, new Date(0)] },
			new Date(now.getTime() - WINDOW_MS),
		],
	};
	const usedWindow = {
		$cond: [
			expired,
			0,
			{ $max: [0, { $ifNull: [`$${fields.windowUsed}`, 0] }] },
		],
	};
	const usedWeek = {
		$cond: [
			{ $ne: [`$${fields.weekReset}`, week.key] },
			0,
			{ $max: [0, { $ifNull: [`$${fields.weekUsed}`, 0] }] },
		],
	};
	const conditions: unknown[] = [];
	if (validLimit(perDay)) {
		conditions.push({ $lt: [usedWindow, perDay] });
	}
	if (validLimit(perWeek)) {
		conditions.push({ $lt: [usedWeek, perWeek] });
	}
	if (conditions.length === 0) {
		// A plan without any readable limit is a broken setting, not an
		// unlimited plan.
		return {
			allowed: false,
			reason: "daily_limit",
			retryAfterSeconds: QUOTA_WINDOW_HOURS * 3600,
		};
	}
	// MongoDB checks the limits and increments the same document atomically.
	// Both counters are kept for every plan, also where one has no limit.
	const result = await client
		.db()
		.collection("organization")
		.updateOne({ id: orgId, $expr: { $and: conditions } }, [
			{
				$set: {
					[fields.windowStart]: {
						$cond: [expired, now.toISOString(), `$${fields.windowStart}`],
					},
					[fields.windowUsed]: { $add: [usedWindow, 1] },
					[fields.weekUsed]: { $add: [usedWeek, 1] },
					[fields.weekReset]: week.key,
					updatedAt: now,
				},
			},
		]);
	if (result.modifiedCount === 1) {
		return { allowed: true };
	}
	return refusal(orgId, fields, perWeek, now);
}

export async function checkAndConsumeQuota(
	orgId: string,
	tier: string,
	type: QuotaType
): Promise<boolean> {
	return (await consumeQuota(orgId, tier, type)).allowed;
}

/**
 * Gives back one use that was counted for nothing: the answer never came.
 * A week that is over is left alone, and no counter goes below zero.
 */
export async function refundQuota(
	orgId: string,
	type: QuotaType
): Promise<void> {
	const fields = QUOTA_FIELDS[type];
	const organizations = client.db().collection("organization");
	await Promise.all([
		organizations.updateOne(
			{ id: orgId, [fields.windowUsed]: { $gt: 0 } },
			{ $inc: { [fields.windowUsed]: -1 } }
		),
		organizations.updateOne(
			{
				id: orgId,
				[fields.weekReset]: weekWindow(new Date()).key,
				[fields.weekUsed]: { $gt: 0 },
			},
			{ $inc: { [fields.weekUsed]: -1 } }
		),
	]);
}

function usageOf(
	org: Record<string, unknown> | null,
	fields: QuotaFields,
	now: Date
) {
	const start = Date.parse(String(org?.[fields.windowStart] ?? ""));
	const windowExpired =
		!Number.isFinite(start) || now.getTime() - start >= WINDOW_MS;
	const week = weekWindow(now);
	return {
		windowUsed: windowExpired
			? 0
			: Math.max(0, Number(org?.[fields.windowUsed] ?? 0)),
		windowResetAt: windowExpired
			? null
			: new Date(start + WINDOW_MS).toISOString(),
		weekUsed:
			org?.[fields.weekReset] === week.key
				? Math.max(0, Number(org?.[fields.weekUsed] ?? 0))
				: 0,
		weekResetAt: week.endsAt.toISOString(),
	};
}

/**
 * What an account has used and what its plan allows. The `*Window*` fields
 * are the ones older clients read: for chat on a plan without a daily limit
 * they carry the weekly numbers, so a usage bar still shows the limit that
 * applies. The `chatDay*` and `chatWeek*` fields say exactly which is which.
 */
export async function getQuotaUsage(orgId: string, tier: string) {
	const limits = tierQuota(tier);
	const org = await client.db().collection("organization").findOne({
		id: orgId,
	});
	const now = new Date();
	const search = usageOf(org, QUOTA_FIELDS.search, now);
	const chat = usageOf(org, QUOTA_FIELDS.chat, now);
	const chatDaily = limits.chatPerDay !== null;

	return {
		searchWindowUsed: search.windowUsed,
		searchWindowLimit: limits.searchPerDay,
		searchWindowHours: QUOTA_WINDOW_HOURS,
		searchWindowResetAt: search.windowResetAt,
		chatWindowUsed: chatDaily ? chat.windowUsed : chat.weekUsed,
		chatWindowLimit: limits.chatPerDay ?? limits.chatPerWeek,
		chatWindowHours: chatDaily ? QUOTA_WINDOW_HOURS : 7 * 24,
		chatWindowResetAt: chatDaily ? chat.windowResetAt : chat.weekResetAt,
		chatDayUsed: chat.windowUsed,
		chatDayLimit: limits.chatPerDay,
		chatDayResetAt: chat.windowResetAt,
		chatWeekUsed: chat.weekUsed,
		chatWeekLimit: limits.chatPerWeek,
		chatWeekResetAt: chat.weekResetAt,
		searchCostWeight: limits.searchCostWeight,
		chatCostWeight: limits.chatCostWeight,
	};
}
