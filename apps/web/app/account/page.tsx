import type { Metadata } from "next";

import { AccountClient, type UsageData } from "@/src/components/account-client";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";
import { type MyUsage, USAGE_SYNC_AVAILABLE } from "@/src/lib/usage";

export const metadata: Metadata = {
	title: "Account",
};

export default async function AccountPage() {
	const session = await getServerSession();
	if (!session) {
		return null;
	}
	const [subscriptionResult, usageResult, tokenUsageResult] =
		await Promise.allSettled([
			serverFetch<{ tier: string }>("/api/billing/subscription"),
			serverFetch<UsageData>("/api/billing/usage"),
			USAGE_SYNC_AVAILABLE
				? serverFetch<MyUsage>("/api/usage/me")
				: Promise.reject(new Error("usage sync is not out yet")),
		]);

	const user = {
		email: session.user.email,
		name: session.user.name,
		username: session.user.username ?? "",
		image: session.user.image ?? null,
		tier:
			subscriptionResult.status === "fulfilled"
				? subscriptionResult.value.tier
				: "unavailable",
	};
	const usage = usageResult.status === "fulfilled" ? usageResult.value : null;

	const tokenUsage =
		tokenUsageResult.status === "fulfilled" ? tokenUsageResult.value : null;

	return <AccountClient tokenUsage={tokenUsage} usage={usage} user={user} />;
}
