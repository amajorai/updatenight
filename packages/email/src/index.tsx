import { serverSiteUrl } from "@updatenight/env/site";
import type { User } from "@updatenight/types";
import {
	type ProviderDeps,
	sendWithUseSend,
	stableKey,
	type UseSendConfig,
} from "./provider.ts";
import {
	deliver,
	readUseSendConfig,
	type SendOptions,
	type SendResult,
} from "./send.ts";
import { type DigestItem, renderDigest } from "./templates/digest.tsx";
import { renderFollow } from "./templates/follow.tsx";
import { renderFoundingThankYou } from "./templates/founding-thank-you.tsx";
import { renderJobMatch } from "./templates/job-match.tsx";
import { renderMagicLink } from "./templates/magic-link.tsx";
import { renderOrganizationInvitation } from "./templates/organization-invitation.tsx";
import { renderPasswordLink } from "./templates/password-link.tsx";
import { renderReply } from "./templates/reply.tsx";
import { renderTeamNotice } from "./templates/team-notice.tsx";
import { renderVerifyAccount } from "./templates/verify-account.tsx";
import { renderWelcome } from "./templates/welcome.tsx";

export type { SendOptions, SendResult } from "./send.ts";
export type { DigestItem } from "./templates/digest.tsx";

// Every mail goes out through useSend (send.ts), with a plain-text twin and a
// stable idempotency key, so a retried request never mails twice. Every link
// to the site takes the address from the server's one setting (SITE_URL),
// read when the mail is sent.

export async function sendWelcome(
	user: Pick<User, "email" | "name">,
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderWelcome({
		name: user.name,
		siteUrl: serverSiteUrl(),
	});
	return deliver(user.email, email, {
		idempotencyKey: options.idempotencyKey ?? stableKey("welcome", user.email),
		template: "welcome",
	});
}

export async function sendMagicLink(
	user: Pick<User, "email">,
	url: string,
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderMagicLink({
		email: user.email,
		siteUrl: serverSiteUrl(),
		url,
	});
	return deliver(user.email, email, {
		idempotencyKey:
			options.idempotencyKey ?? stableKey("magic-link", user.email, url),
		template: "magic-link",
	});
}

// The mail of POST /api/auth/send-verification-email. Anybody can ask for it
// for any unconfirmed account, so it says that an account was created and
// asks the reader to click only if that was them.
export async function sendAccountVerification(
	user: Pick<User, "email">,
	url: string,
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderVerifyAccount({
		email: user.email,
		siteUrl: serverSiteUrl(),
		url,
	});
	return deliver(user.email, email, {
		idempotencyKey:
			options.idempotencyKey ?? stableKey("verify", user.email, url),
		template: "verify-account",
	});
}

// The link of "Forgot password" and of "Set a password". Anybody can ask for
// it for any address, so it says that a password was asked for and that
// nothing changes unless the reader opens it.
export async function sendPasswordLink(
	user: Pick<User, "email">,
	url: string,
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderPasswordLink({
		email: user.email,
		siteUrl: serverSiteUrl(),
		url,
	});
	return deliver(user.email, email, {
		idempotencyKey:
			options.idempotencyKey ?? stableKey("password", user.email, url),
		template: "password-link",
	});
}

export async function sendDigest(
	user: Pick<User, "email" | "name">,
	items: DigestItem[],
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderDigest({
		items,
		name: user.name,
		siteUrl: serverSiteUrl(),
	});
	return deliver(user.email, email, {
		idempotencyKey:
			options.idempotencyKey ??
			stableKey(
				"digest",
				user.email,
				...items.map(
					(item) =>
						`${item.kind}:${item.componentLibrarySlug ?? ""}:${item.slug}`
				)
			),
		template: "digest",
	});
}

export async function sendFoundingThankYou(
	user: Pick<User, "email" | "name">,
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderFoundingThankYou({
		name: user.name,
		siteUrl: serverSiteUrl(),
	});
	return deliver(user.email, email, {
		idempotencyKey: options.idempotencyKey ?? stableKey("founding", user.email),
		template: "founding-thank-you",
	});
}

/** An invitation to an organization; the names are only ever text. */
export async function sendOrganizationInvitation(
	invite: {
		email: string;
		inviterName: string;
		organizationName: string;
		role: string;
		url: string;
	},
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderOrganizationInvitation({
		inviterName: invite.inviterName,
		organizationName: invite.organizationName,
		role: invite.role,
		siteUrl: serverSiteUrl(),
		url: invite.url,
	});
	return deliver(invite.email, email, {
		idempotencyKey:
			options.idempotencyKey ??
			stableKey("invitation", invite.email, invite.url),
		template: "organization-invitation",
	});
}

/** The way out of one kind of alert mail, as a page and as mail headers. */
export interface AlertWayOut {
	/** List-Unsubscribe and List-Unsubscribe-Post, for the mail program's button. */
	headers: Record<string, string>;
	/** The page that turns this kind of mail off; it works signed out. */
	pageUrl: string;
}

/** Tells a member that somebody follows them. */
export async function sendFollowAlert(
	alert: {
		/** Null for a follower without a public profile. */
		followerHandle: string | null;
		followerHeadline?: string;
		followerName: string;
		/** The handle of the member this goes to. */
		ownHandle: string;
		to: string;
		wayOut: AlertWayOut;
	},
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderFollow({
		followerHandle: alert.followerHandle,
		followerHeadline: alert.followerHeadline,
		followerName: alert.followerName,
		manageUrl: alert.wayOut.pageUrl,
		ownHandle: alert.ownHandle,
		siteUrl: serverSiteUrl(),
	});
	return deliver(alert.to, email, {
		headers: alert.wayOut.headers,
		idempotencyKey:
			options.idempotencyKey ??
			stableKey(
				"follow",
				alert.to,
				alert.followerHandle ?? "",
				alert.followerName
			),
		template: "follow",
	});
}

/** Tells a member who is open to work about a new job that fits them. */
export async function sendJobAlert(
	alert: {
		companyName: string;
		/** Why the job fits, one line each. */
		reasons: string[];
		slug: string;
		title: string;
		to: string;
		wayOut: AlertWayOut;
	},
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderJobMatch({
		companyName: alert.companyName,
		manageUrl: alert.wayOut.pageUrl,
		reasons: alert.reasons,
		siteUrl: serverSiteUrl(),
		slug: alert.slug,
		title: alert.title,
	});
	return deliver(alert.to, email, {
		headers: alert.wayOut.headers,
		idempotencyKey:
			options.idempotencyKey ?? stableKey("job", alert.to, alert.slug),
		template: "job-match",
	});
}

/** Tells a member that somebody replied to their post. */
export async function sendReplyAlert(
	alert: {
		/** The reply itself: its page shows it under the post it answers. */
		postId: string;
		replierName: string;
		replyText: string;
		to: string;
		wayOut: AlertWayOut;
	},
	options: SendOptions = {}
): Promise<SendResult> {
	const email = await renderReply({
		manageUrl: alert.wayOut.pageUrl,
		postId: alert.postId,
		replierName: alert.replierName,
		replyText: alert.replyText,
		siteUrl: serverSiteUrl(),
	});
	return deliver(alert.to, email, {
		headers: alert.wayOut.headers,
		idempotencyKey:
			options.idempotencyKey ?? stableKey("reply", alert.to, alert.postId),
		template: "reply",
	});
}

/**
 * The site's own inbox: the contact address the site gives, which the team
 * reads. Notices that need someone on the team go here.
 */
export const TEAM_INBOX = "hello@updatenight.com";

/**
 * A notice to the team, such as a new sponsor to review, in the shared layout
 * and sent through useSend like every other mail (USESEND_API_KEY,
 * USESEND_URL, EMAIL_FROM). The plain text part is the notice as written. A
 * reply goes to `replyTo` when one is given, else to EMAIL_REPLY_TO. Throws when the mail was not sent, also when no key is set.
 */
export async function sendTeamNotice(
	notice: {
		replyTo?: string;
		subject: string;
		text: string;
	},
	{
		config = readUseSendConfig(),
		...deps
	}: ProviderDeps & {
		config?: UseSendConfig;
	} = {}
): Promise<void> {
	const email = await renderTeamNotice({
		siteUrl: serverSiteUrl(),
		subject: notice.subject,
		text: notice.text,
	});
	const result = await sendWithUseSend(
		{
			html: email.html,
			idempotencyKey: stableKey("team-notice", notice.subject, notice.text),
			subject: notice.subject,
			template: "team-notice",
			text: notice.text,
			to: TEAM_INBOX,
			...(notice.replyTo ? { replyTo: notice.replyTo } : {}),
		},
		config,
		deps
	);
	if (result.status !== "sent") {
		throw new Error(`The notice was not sent: ${result.reason}`);
	}
}
