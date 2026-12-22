import type { TwoStepStatus } from "@updatenight/config/two-step";
import type { Metadata } from "next";
import { AccountClient, type UsageData } from "@/src/components/account-client";
import { AlertSettings } from "@/src/components/alerts/alert-settings";
import { EmailSettings } from "@/src/components/newsletter/email-settings";
import { TwoStepSettings } from "@/src/components/two-step/two-step-settings";
import { VerifyEmailPanel } from "@/src/components/verify-email";
import { readMyAlerts } from "@/src/lib/alerts";
import { isNotFoundError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import { readMyNewsletter } from "@/src/lib/newsletter";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { serverFetch } from "@/src/lib/server-api";
import type { MyUsage } from "@/src/lib/usage";
import { isUsageSyncOn } from "@/src/lib/usage-server";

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
	const [
		subscriptionResult,
		usageResult,
		tokenUsageResult,
		newsletterResult,
		alertsResult,
		twoStepResult,
	] = await Promise.allSettled([
		serverFetch<{ tier: string }>("/api/billing/subscription"),
		serverFetch<UsageData>("/api/billing/usage"),
		// Token usage sharing: left out while USAGE_SYNC_ENABLED is not "true".
		isUsageSyncOn()
			? serverFetch<MyUsage>("/api/usage/me")
			: Promise.reject(new Error("usage sync is switched off")),
		newsletterPublic
			? serverFetch<unknown>("/api/newsletter/me")
			: Promise.resolve(null),
		serverFetch<unknown>("/api/alerts/me"),
		serverFetch<TwoStepStatus>("/api/two-step"),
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
	// Shown with the newsletter switch off too: the address opens the whole
	// account, not only the digest.
	const emailSection =
		session.user.emailVerified === false ? (
			<>
				<VerifyEmailPanel email={session.user.email} />
				{newsletter}
			</>
		) : (
			newsletter
		);

	// Alerts answer 404 while the server has both channels off: then the
	// section is left out. After any other failure the section asks again
	// from the browser, and stays out if that answer is a 404 too.
	const alertsOff =
		alertsResult.status === "rejected" && isNotFoundError(alertsResult.reason);
	const alerts = alertsOff ? null : (
		<AlertSettings
			initial={
				alertsResult.status === "fulfilled"
					? readMyAlerts(alertsResult.value)
					: null
			}
		/>
	);

	const tokenUsage =
		tokenUsageResult.status === "fulfilled" ? tokenUsageResult.value : null;

	return (
		<AccountClient
			alerts={alerts}
			newsletter={emailSection}
			tokenUsage={tokenUsage}
			twoStep={
				<TwoStepSettings
					initial={
						twoStepResult.status === "fulfilled" ? twoStepResult.value : null
					}
				/>
			}
			usage={usage}
			user={user}
		/>
	);
}
