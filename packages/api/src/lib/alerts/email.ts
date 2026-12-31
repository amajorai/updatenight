import {
	type AlertTokenKind,
	signAlertToken,
} from "@updatenight/db/newsletter-tokens";
import type {
	AlertWayOut,
	sendFollowAlert,
	sendReplyAlert,
} from "@updatenight/email";
import { type EmailAlertsConfig, emailAlertsConfig } from "./config.ts";
import { nameOf, type SendOutcome } from "./messages.ts";
import { readAlertAccount, readEmailOff } from "./store.ts";

/**
 * The follow and reply mails. They go only to a confirmed address, only
 * while the member has not turned that kind off, and only with a signed link
 * that turns it off without signing in. Every mail that is not sent leaves
 * one log line with the kind and the reason, never an address or a token.
 */

export interface AlertMailDeps {
	config: () => EmailAlertsConfig | null;
	log: (line: string) => void;
	now: () => Date;
	readAccount: typeof readAlertAccount;
	readEmailOff: typeof readEmailOff;
	sendFollow: typeof sendFollowAlert;
	sendReply: typeof sendReplyAlert;
}

// The mail code reads the server settings when it loads, so it loads with
// the first mail.
const defaultDeps: AlertMailDeps = {
	config: () => emailAlertsConfig(),
	log: (line) => console.warn(line),
	now: () => new Date(),
	readAccount: readAlertAccount,
	readEmailOff,
	sendFollow: async (...args) =>
		(await import("@updatenight/email")).sendFollowAlert(...args),
	sendReply: async (...args) =>
		(await import("@updatenight/email")).sendReplyAlert(...args),
};

/** True when this server mails follow and reply alerts. */
export function mailsAlerts(): boolean {
	return emailAlertsConfig() !== null;
}

/** The page that turns one kind of alert mail off, for a signed token. */
export function alertUnsubscribePageUrl(
	siteUrl: string,
	token?: string
): string {
	const page = `${siteUrl}/alerts/unsubscribe`;
	return token ? `${page}?token=${encodeURIComponent(token)}` : page;
}

/** The page link and the one-click headers (RFC 8058) of one mail. */
export function alertWayOut(
	config: EmailAlertsConfig,
	kind: AlertTokenKind,
	userId: string
): AlertWayOut {
	const token = signAlertToken(config.keys, { kind, userId });
	return {
		headers: {
			"List-Unsubscribe": `<${config.publicApiUrl}/api/alerts/email/u/${token}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
		pageUrl: alertUnsubscribePageUrl(config.siteUrl, token),
	};
}

/** What mailOne reads; each kind of mail brings its own way to send. */
export type MailOneDeps = Pick<
	AlertMailDeps,
	"config" | "log" | "readAccount" | "readEmailOff"
>;

type SendOne = (
	to: string,
	wayOut: AlertWayOut
) => ReturnType<typeof sendFollowAlert>;

/** Checks the member and the setting, then sends. Never throws. */
export async function mailOne(
	kind: AlertTokenKind,
	ownerId: string,
	deps: MailOneDeps,
	send: SendOne
): Promise<SendOutcome> {
	const config = deps.config();
	if (!config) {
		return "skipped";
	}
	const logReason = (reason: string) =>
		deps.log(`[alerts] ${kind} mail not sent: ${reason}`);
	const skipped = (reason: string): SendOutcome => {
		logReason(reason);
		return "skipped";
	};
	try {
		const account = await deps.readAccount(ownerId);
		if (!account) {
			return skipped("no account with an address");
		}
		if (account.banned) {
			return skipped("the account is closed");
		}
		if (!account.verified) {
			return skipped("the address is not confirmed");
		}
		const wayOut = alertWayOut(config, kind, ownerId);
		// Read last, so a mail that was just turned off does not go out.
		const off = await deps.readEmailOff(ownerId);
		if (off.includes(kind)) {
			return skipped("turned off by the member");
		}
		const result = await send(account.email, wayOut);
		return result.status === "sent" ? "sent" : skipped(result.reason);
	} catch (error) {
		logReason(error instanceof Error ? error.name : "error");
		return "failed";
	}
}

/** Mails a member that somebody replied to their post. Never throws. */
export async function mailReply(
	input: {
		actorName: string;
		ownerId: string;
		/** The reply's own post id. */
		postId: string;
		text: string;
	},
	deps: AlertMailDeps = defaultDeps
): Promise<boolean> {
	const outcome = await mailOne("reply", input.ownerId, deps, (to, wayOut) =>
		deps.sendReply(
			{
				postId: input.postId,
				replierName: nameOf(input.actorName),
				replyText: input.text,
				to,
				wayOut,
			},
			{ idempotencyKey: `reply:${input.postId}:${input.ownerId}` }
		)
	);
	return outcome === "sent";
}

/** Mails a member that somebody follows them. Never throws. */
export async function mailFollow(
	input: {
		/** Null for a follower without a public profile. */
		actorHandle: string | null;
		actorHeadline: string | null;
		actorId: string;
		actorName: string;
		ownerId: string;
		ownHandle: string;
	},
	deps: AlertMailDeps = defaultDeps
): Promise<boolean> {
	// One mail per follower and member a day, also across servers.
	const day = deps.now().toISOString().slice(0, 10);
	const outcome = await mailOne("follow", input.ownerId, deps, (to, wayOut) =>
		deps.sendFollow(
			{
				followerHandle: input.actorHandle,
				followerHeadline: input.actorHeadline ?? undefined,
				followerName: nameOf(input.actorName),
				ownHandle: input.ownHandle,
				to,
				wayOut,
			},
			{ idempotencyKey: `follow:${input.actorId}:${input.ownerId}:${day}` }
		)
	);
	return outcome === "sent";
}
