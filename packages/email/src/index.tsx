import { serverSiteUrl } from "@updatenight/env/site";
import type { User } from "@updatenight/types";
import { stableKey } from "./provider.ts";
import { deliver, type SendOptions, type SendResult } from "./send.ts";
import { type DigestItem, renderDigest } from "./templates/digest.tsx";
import { renderFoundingThankYou } from "./templates/founding-thank-you.tsx";
import { renderMagicLink } from "./templates/magic-link.tsx";
import { renderOrganizationInvitation } from "./templates/organization-invitation.tsx";
import { renderPasswordLink } from "./templates/password-link.tsx";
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

/**
 * The site's own inbox: the contact address the site gives, which the team
 * reads. Notices that need someone on the team go here.
 */
export const TEAM_INBOX = "hello@updatenight.com";

/**
 * A plain text notice to the team, such as a new sponsor to review. A reply
 * goes to `replyTo` when one is given. Throws when the mail was not sent.
 */
export async function sendTeamNotice(notice: {
	replyTo?: string;
	subject: string;
	text: string;
}): Promise<void> {
	const { error } = await resend.emails.send({
		from: FROM,
		to: TEAM_INBOX,
		subject: notice.subject,
		text: notice.text,
		...(notice.replyTo ? { replyTo: notice.replyTo } : {}),
	});
	if (error) {
		throw new Error(`The notice was not sent: ${error.name}`);
	}
}
