import { TIER_QUOTAS } from "@updatenight/config";
import { client } from "@updatenight/db";
import {
	isSubscriptionCurrentlyActive,
	type SubscriptionAccess,
} from "./subscription-access.ts";

export type QuotaType = "search" | "chat";

interface AuthUserRecord {
	_id: string;
	personalOrgId?: string;
}

interface AuthMemberRecord {
	createdAt?: Date;
	id: string;
	organizationId: string;
	role: string;
	updatedAt?: Date;
	userId: string;
}

interface OrganizationRecord {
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

function getWeekKey(): string {
	const now = new Date();
	const jan1 = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
	const dayOfYear =
		Math.ceil((now.getTime() - jan1.getTime()) / 86_400_000) + 1;
	const weekNum = Math.ceil(dayOfYear / 7);
	return `${now.getUTCFullYear()}-W${weekNum.toString().padStart(2, "0")}`;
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

	const user = await users.findOne({ _id: userId });
	const storedOrgId = user?.personalOrgId;
	if (storedOrgId) {
		const exists = await organizations.findOne({ id: storedOrgId });
		if (exists) {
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

	const orgId = crypto.randomUUID();
	const now = new Date();
	const displayName = userName ?? userEmail.split("@")[0];
	const slug = `personal-${userId.slice(0, 8).toLowerCase()}`;

	await organizations.insertOne({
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
	});

	await membersCollection.insertOne({
		id: crypto.randomUUID(),
		userId,
		organizationId: orgId,
		role: "owner",
		createdAt: now,
		updatedAt: now,
	});

	await users.updateOne({ _id: userId }, { $set: { personalOrgId: orgId } });

	return orgId;
}

export async function getUserTier(userId: string): Promise<string> {
	const { Subscription } = await import("@updatenight/db");
	const sub = await Subscription.findOne({
		userId,
	}).lean<SubscriptionAccess | null>();
	if (!(sub && isSubscriptionCurrentlyActive(sub))) {
		return "free";
	}
	return sub.tier ?? "free";
}

export async function checkAndConsumeQuota(
	orgId: string,
	tier: string,
	type: QuotaType
): Promise<boolean> {
	const limits =
		TIER_QUOTAS[tier as keyof typeof TIER_QUOTAS] ?? TIER_QUOTAS.free;

	const windowLimit =
		type === "search" ? limits.searchWindow : limits.chatWindow;
	const windowHours =
		type === "search" ? limits.searchWindowHours : limits.chatWindowHours;
	const weekLimit = type === "search" ? limits.searchWeekly : limits.chatWeekly;

	const windowStartField =
		type === "search" ? "searchWindowStart" : "chatWindowStart";
	const windowUsedField =
		type === "search" ? "searchWindowUsed" : "chatWindowUsed";
	const weekUsedField = type === "search" ? "searchWeekUsed" : "chatWeekUsed";
	const weekResetField =
		type === "search" ? "searchWeekReset" : "chatWeekReset";

	const weekKey = getWeekKey();
	const now = new Date();
	const windowMs = windowHours * 3_600_000;

	const db = client.db();
	const org = await db.collection("organization").findOne({ id: orgId });
	if (!org) {
		return false;
	}

	const rawWindowStart = org[windowStartField] as string | undefined;
	const windowStart = rawWindowStart ? new Date(rawWindowStart) : null;
	const windowExpired =
		!windowStart || now.getTime() - windowStart.getTime() >= windowMs;

	const windowUsed = windowExpired
		? 0
		: ((org[windowUsedField] as number) ?? 0);
	const weekUsed =
		org[weekResetField] === weekKey ? ((org[weekUsedField] as number) ?? 0) : 0;

	if (windowUsed >= windowLimit || weekUsed >= weekLimit) {
		return false;
	}

	const newWindowStart = windowExpired ? now.toISOString() : rawWindowStart;

	await db.collection("organization").updateOne(
		{ id: orgId },
		{
			$set: {
				[windowStartField]: newWindowStart,
				[windowUsedField]: windowUsed + 1,
				[weekUsedField]: weekUsed + 1,
				[weekResetField]: weekKey,
				updatedAt: now,
			},
		}
	);

	return true;
}

export async function getQuotaUsage(orgId: string, tier: string) {
	const limits =
		TIER_QUOTAS[tier as keyof typeof TIER_QUOTAS] ?? TIER_QUOTAS.free;

	const db = client.db();
	const org = await db.collection("organization").findOne({ id: orgId });

	const now = Date.now();

	const searchWindowMs = limits.searchWindowHours * 3_600_000;
	const rawSearchStart = org?.searchWindowStart as string | undefined;
	const searchWindowStart = rawSearchStart ? new Date(rawSearchStart) : null;
	const searchWindowExpired =
		!searchWindowStart || now - searchWindowStart.getTime() >= searchWindowMs;
	const searchWindowUsed = searchWindowExpired
		? 0
		: ((org?.searchWindowUsed as number) ?? 0);
	const searchWindowResetAt = searchWindowExpired
		? null
		: new Date(searchWindowStart.getTime() + searchWindowMs).toISOString();

	const chatWindowMs = limits.chatWindowHours * 3_600_000;
	const rawChatStart = org?.chatWindowStart as string | undefined;
	const chatWindowStart = rawChatStart ? new Date(rawChatStart) : null;
	const chatWindowExpired =
		!chatWindowStart || now - chatWindowStart.getTime() >= chatWindowMs;
	const chatWindowUsed = chatWindowExpired
		? 0
		: ((org?.chatWindowUsed as number) ?? 0);
	const chatWindowResetAt = chatWindowExpired
		? null
		: new Date(chatWindowStart.getTime() + chatWindowMs).toISOString();

	return {
		searchWindowUsed,
		searchWindowLimit: limits.searchWindow,
		searchWindowHours: limits.searchWindowHours,
		searchWindowResetAt,
		chatWindowUsed,
		chatWindowLimit: limits.chatWindow,
		chatWindowHours: limits.chatWindowHours,
		chatWindowResetAt,
		searchCostWeight: limits.searchCostWeight,
		chatCostWeight: limits.chatCostWeight,
	};
}
