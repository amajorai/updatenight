import type { Metadata } from "next";

import { AccountClient } from "@/src/components/account-client";
import { getServerSession } from "@/src/lib/auth-server";

export const metadata: Metadata = {
	title: "Account — Update Night",
};

interface UsageData {
	chatCostWeight: number;
	chatWindowHours: number;
	chatWindowLimit: number;
	chatWindowResetAt: string | null;
	chatWindowUsed: number;
	searchCostWeight: number;
	searchWindowHours: number;
	searchWindowLimit: number;
	searchWindowResetAt: string | null;
	searchWindowUsed: number;
	tier: string;
}

async function fetchUsage(userId: string): Promise<UsageData | null> {
	try {
		const [{ connectMongo, Subscription, client }, { TIER_QUOTAS }] =
			await Promise.all([
				import("@updatenight/db"),
				import("@updatenight/config"),
			]);
		await connectMongo();

		const sub = (await Subscription.findOne({ userId }).lean()) as {
			tier?: string;
			status?: string;
		} | null;
		const tier = sub?.status === "active" ? (sub.tier ?? "free") : "free";

		const db = client.db();
		// biome-ignore lint/suspicious/noExplicitAny: MongoDB _id can be ObjectId or string depending on auth adapter
		const userDoc = await db.collection("user").findOne({ _id: userId as any });
		const personalOrgId = userDoc?.personalOrgId as string | undefined;
		const orgDoc = personalOrgId
			? await db.collection("organization").findOne({ id: personalOrgId })
			: null;

		const limits =
			TIER_QUOTAS[tier as keyof typeof TIER_QUOTAS] ?? TIER_QUOTAS.free;
		const now = Date.now();

		const searchWindowMs = limits.searchWindowHours * 3_600_000;
		const rawSearchStart = orgDoc?.searchWindowStart as string | undefined;
		const searchWindowStart = rawSearchStart ? new Date(rawSearchStart) : null;
		const searchExpired =
			!searchWindowStart || now - searchWindowStart.getTime() >= searchWindowMs;
		const searchWindowUsed = searchExpired
			? 0
			: ((orgDoc?.searchWindowUsed as number) ?? 0);
		const searchWindowResetAt = searchExpired
			? null
			: new Date(searchWindowStart.getTime() + searchWindowMs).toISOString();

		const chatWindowMs = limits.chatWindowHours * 3_600_000;
		const rawChatStart = orgDoc?.chatWindowStart as string | undefined;
		const chatWindowStart = rawChatStart ? new Date(rawChatStart) : null;
		const chatExpired =
			!chatWindowStart || now - chatWindowStart.getTime() >= chatWindowMs;
		const chatWindowUsed = chatExpired
			? 0
			: ((orgDoc?.chatWindowUsed as number) ?? 0);
		const chatWindowResetAt = chatExpired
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
			tier,
		};
	} catch {
		return null;
	}
}

export default async function AccountPage() {
	const session = await getServerSession();
	if (!session) {
		return null;
	}

	const usage = await fetchUsage(session.user.id);

	const user = {
		email: session.user.email,
		name: session.user.name,
		username: session.user.username ?? "",
		image: session.user.image ?? null,
		tier: usage?.tier ?? "free",
	};

	return <AccountClient usage={usage} user={user} />;
}
