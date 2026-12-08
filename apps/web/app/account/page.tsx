import type { Metadata } from "next";

import { AccountClient, type UsageData } from "@/src/components/account-client";
import { EmailSettings } from "@/src/components/newsletter/email-settings";
import { getServerSession } from "@/src/lib/auth-server";
import { readMyNewsletter } from "@/src/lib/newsletter";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Account",
};

export default async function AccountPage() {
	const session = await getServerSession();
	if (!session) {
		return null;
	}
	// The member's newsletter settings are a public newsletter surface: while
	// the switch is off the section is left out and /api/newsletter/me is not
	// asked.
	const newsletterPublic = isNewsletterPublic();
	const [subscriptionResult, usageResult, newsletterResult] =
		await Promise.allSettled([
			serverFetch<{ tier: string }>("/api/billing/subscription"),
			serverFetch<UsageData>("/api/billing/usage"),
			newsletterPublic
				? serverFetch<unknown>("/api/newsletter/me")
				: Promise.resolve(null),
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
	const newsletter = newsletterPublic ? (
		<EmailSettings
			initial={
				newsletterResult.status === "fulfilled"
					? readMyNewsletter(newsletterResult.value)
					: null
			}
		/>
	) : null;

	return <AccountClient newsletter={newsletter} usage={usage} user={user} />;
}
