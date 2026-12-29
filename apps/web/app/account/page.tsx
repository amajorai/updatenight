import type { TwoStepStatus } from "@updatenight/config/two-step";
import type { MessageSettings as MessageSettingsData } from "@updatenight/types";
import type { Metadata } from "next";
import { AccountClient, type UsageData } from "@/src/components/account-client";
import { AlertSettings } from "@/src/components/alerts/alert-settings";
import { EventWebhookSettings } from "@/src/components/event-webhooks/event-webhook-settings";
import { MessageSettings } from "@/src/components/messages/message-settings";
import { EmailSettings } from "@/src/components/newsletter/email-settings";
import { ProDiscordCard } from "@/src/components/pro-discord/pro-discord-card";
import { SocialLinkSettings } from "@/src/components/social-links/social-link-settings";
import { TwoStepSettings } from "@/src/components/two-step/two-step-settings";
import { VerifyEmailPanel } from "@/src/components/verify-email";
import { readMyAlerts } from "@/src/lib/alerts";
import { isNotFoundError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import { readMyEventWebhooks } from "@/src/lib/event-webhooks";
import { areMessagesOn } from "@/src/lib/messages-server";
import { readMyNewsletter } from "@/src/lib/newsletter";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { readMyProDiscord } from "@/src/lib/pro-discord";
import { serverFetch } from "@/src/lib/server-api";
import { readMySocialLinks } from "@/src/lib/social-links";
import type { MyUsage } from "@/src/lib/usage";
import { isUsageSyncOn } from "@/src/lib/usage-server";

export const metadata: Metadata = {
	title: "Account",
};

/** Linked accounts, left out while they are off: the server answers 404 then. */
function socialLinkSection(result: PromiseSettledResult<unknown>) {
	if (result.status === "fulfilled") {
		return <SocialLinkSettings initial={readMySocialLinks(result.value)} />;
	}
	return isNotFoundError(result.reason) ? null : (
		<SocialLinkSettings initial={null} />
	);
}

// The Discord group of Pro answers 404 while it is off, and the section is
// left out. The card itself stays out for a member without Pro and a place.
function discordSection(result: PromiseSettledResult<unknown>, tier: string) {
	if (result.status === "rejected" && isNotFoundError(result.reason)) {
		return null;
	}
	return (
		<ProDiscordCard
			initial={
				result.status === "fulfilled" ? readMyProDiscord(result.value) : null
			}
			paid={!["free", "unavailable"].includes(tier)}
		/>
	);
}

// Event webhooks answer 404 while the server has them off, and the section is
// left out.
function webhooksSection(result: PromiseSettledResult<unknown>) {
	if (result.status === "rejected" && isNotFoundError(result.reason)) {
		return null;
	}
	return (
		<EventWebhookSettings
			initial={
				result.status === "fulfilled" ? readMyEventWebhooks(result.value) : null
			}
		/>
	);
}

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
		messagesResult,
		socialLinksResult,
		discordResult,
		eventWebhooksResult,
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
		// Null while direct messages are off; then the section is left out.
		areMessagesOn().then((on) =>
			on ? serverFetch<MessageSettingsData>("/api/messages/settings") : null
		),
		serverFetch<unknown>("/api/social-links/me"),
		serverFetch<unknown>("/api/pro-discord/me"),
		serverFetch<unknown>("/api/event-webhooks"),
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

	// Alerts answer 404 while the server has every channel off: then the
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

	const messageSettings =
		messagesResult.status === "fulfilled" ? messagesResult.value : null;
	const messages =
		messagesResult.status === "fulfilled" && !messageSettings ? null : (
			<MessageSettings initial={messageSettings} />
		);

	const tokenUsage =
		tokenUsageResult.status === "fulfilled" ? tokenUsageResult.value : null;

	return (
		<AccountClient
			alerts={alerts}
			discordGroup={discordSection(discordResult, user.tier)}
			eventWebhooks={webhooksSection(eventWebhooksResult)}
			messages={messages}
			newsletter={emailSection}
			socials={socialLinkSection(socialLinksResult)}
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
