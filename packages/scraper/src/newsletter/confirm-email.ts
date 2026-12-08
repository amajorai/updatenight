/**
 * The email that asks a new reader to confirm their address (double
 * opt-in). Plain and short, one button. Nothing else is sent to an address
 * before it is confirmed.
 *
 * It carries an unsubscribe link and header like every other email of the
 * list: whoever gets it without having asked can stop it in one click, and
 * the provider refuses a message without one.
 */
import {
	CONFIRM_TOKEN_DAYS,
	type NewsletterTokenKeys,
	signConfirmToken,
	signManageToken,
} from "@updatenight/db/newsletter-tokens";
import { type NewsletterSettings, SENDER_LINE } from "./config.ts";
import {
	confirmUrl,
	oneClickUnsubscribeUrl,
	unsubscribePageUrl,
} from "./links.ts";
import type { NewsletterMessage, NewsletterProvider } from "./provider.ts";

export const CONFIRM_SUBJECT = "Confirm your Update Night subscription";

const HTML_ESCAPES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
};
const HTML_SPECIAL_RE = /[&<>"']/g;

function escapeHtml(value: string): string {
	return value.replace(HTML_SPECIAL_RE, (char) => HTML_ESCAPES[char] ?? char);
}

export interface ConfirmationInput {
	keys: NewsletterTokenKeys | null;
	/** When this email is made; the link works for CONFIRM_TOKEN_DAYS after. */
	now: Date;
	settings: Pick<NewsletterSettings, "apiUrl" | "from" | "replyTo" | "siteUrl">;
	subscriberId: string;
	to: string;
}

function textOf(confirm: string, unsubscribe: string): string {
	return [
		"Confirm your address and the Update Night digest starts with the next issue: the new tools and news worth your time, in a few minutes of reading.",
		"",
		`Confirm: ${confirm}`,
		"",
		`The link works for ${CONFIRM_TOKEN_DAYS} days. If you did not ask for this, ignore this email and nothing more will come. To make sure this address never gets the digest: ${unsubscribe}`,
		"",
		SENDER_LINE,
	].join("\n");
}

function htmlOf(confirm: string, unsubscribe: string): string {
	const button = escapeHtml(confirm);
	const leave = escapeHtml(unsubscribe);
	return [
		"<!doctype html>",
		'<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
		`<title>${escapeHtml(CONFIRM_SUBJECT)}</title></head>`,
		"<body style=\"margin:0;padding:0;background:#ffffff;color:#111111;font-family:Georgia,'Times New Roman',serif;\">",
		'<div style="max-width:480px;margin:0 auto;padding:40px 24px;">',
		'<h1 style="font-size:24px;line-height:1.3;font-weight:normal;margin:0 0 16px;">Confirm your address</h1>',
		'<p style="font-size:16px;line-height:1.6;margin:0 0 24px;">Confirm and the Update Night digest starts with the next issue: the new tools and news worth your time, in a few minutes of reading.</p>',
		`<p style="margin:0 0 32px;"><a href="${button}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:15px;padding:12px 24px;border-radius:999px;">Confirm my address</a></p>`,
		`<p style="font-size:13px;line-height:1.6;color:#555555;margin:0 0 8px;">The link works for ${CONFIRM_TOKEN_DAYS} days. If you did not ask for this, ignore this email and nothing more will come. <a href="${leave}" style="color:#555555;">Never send to this address</a>.</p>`,
		`<p style="font-size:12px;line-height:1.6;color:#888888;margin:24px 0 0;">${escapeHtml(SENDER_LINE)}</p>`,
		"</div></body></html>",
	].join("");
}

/**
 * The confirmation email of one reader. Throws NewsletterTokenError when
 * the signing secret is missing, so no email goes out with a dead link.
 */
export function confirmationMessage(
	input: ConfirmationInput
): NewsletterMessage {
	const { keys, now, settings, subscriberId } = input;
	const confirm = confirmUrl(
		settings,
		signConfirmToken(keys, { now, subscriberId })
	);
	const manage = signManageToken(keys, { subscriberId });
	return {
		from: settings.from,
		replyTo: settings.replyTo,
		to: input.to,
		subject: CONFIRM_SUBJECT,
		text: textOf(confirm, unsubscribePageUrl(settings, manage)),
		html: htmlOf(confirm, unsubscribePageUrl(settings, manage)),
		headers: {
			"List-Unsubscribe": `<${oneClickUnsubscribeUrl(settings, manage)}>`,
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
		// One key per reader and send time: a retried request of the same
		// email is not delivered twice, a later one is a new email.
		idempotencyKey: `newsletter-confirm-${subscriberId}-${now.getTime()}`,
	};
}

/** Hands the confirmation email of one reader to the provider. */
export function sendConfirmation(
	provider: NewsletterProvider,
	input: ConfirmationInput
): Promise<string> {
	return provider.send(confirmationMessage(input));
}
