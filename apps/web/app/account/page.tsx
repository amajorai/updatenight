import type { Metadata } from "next";

import { AccountClient, type UsageData } from "@/src/components/account-client";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Account — Update Night",
};

export default async function AccountPage() {
	const session = await getServerSession();
	if (!session) {
		return null;
	}
	const [subscriptionResult, usageResult] = await Promise.allSettled([
		serverFetch<{ tier: string }>("/api/billing/subscription"),
		serverFetch<UsageData>("/api/billing/usage"),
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

	return <AccountClient usage={usage} user={user} />;
}
