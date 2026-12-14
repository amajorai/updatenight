/**
 * The email that asks a new reader to confirm their address (double
 * opt-in). Plain and short, one button. Nothing else is sent to an address
 * before it is confirmed. The HTML is the shared confirm template of
 * packages/email; the plain text says the same words.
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
import { renderNewsletterConfirmHtml } from "@updatenight/email/templates/newsletter-confirm";
import { type NewsletterSettings, SENDER_LINE } from "./config.ts";
import {
	confirmUrl,
	oneClickUnsubscribeUrl,
	unsubscribePageUrl,
} from "./links.ts";
import { unsubscribeHeaders } from "./list-headers.ts";
import type { NewsletterMessage, NewsletterProvider } from "./provider.ts";

export const CONFIRM_SUBJECT = "Confirm your Update Night subscription";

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
		"Confirm and the Update Night digest starts with the next issue: the new tools and news worth your time, in a few minutes of reading.",
		"",
		`Confirm my address: ${confirm}`,
		"",
		`The link works for ${CONFIRM_TOKEN_DAYS} days. Didn't ask for this? Ignore this email and nothing more comes.`,
		"",
		`Never send to this address: ${unsubscribe}`,
		"",
		SENDER_LINE,
	].join("\n");
}

/**
 * The confirmation email of one reader. Throws NewsletterTokenError when
 * the signing secret is missing, so no email goes out with a dead link.
 */
export async function confirmationMessage(
	input: ConfirmationInput
): Promise<NewsletterMessage> {
	const { keys, now, settings, subscriberId } = input;
	const confirm = confirmUrl(
		settings,
		signConfirmToken(keys, { now, subscriberId })
	);
	const manage = signManageToken(keys, { subscriberId });
	const unsubscribe = unsubscribePageUrl(settings, manage);
	const html = await renderNewsletterConfirmHtml({
		confirmUrl: confirm,
		days: CONFIRM_TOKEN_DAYS,
		siteUrl: settings.siteUrl,
		unsubscribeUrl: unsubscribe,
	});
	return {
		from: settings.from,
		replyTo: settings.replyTo,
		to: input.to,
		subject: CONFIRM_SUBJECT,
		text: textOf(confirm, unsubscribe),
		html,
		headers: unsubscribeHeaders(oneClickUnsubscribeUrl(settings, manage)),
		// One key per reader and send time: a retried request of the same
		// email is not delivered twice, a later one is a new email.
		idempotencyKey: `newsletter-confirm-${subscriberId}-${now.getTime()}`,
	};
}

/** Hands the confirmation email of one reader to the provider. */
export async function sendConfirmation(
	provider: NewsletterProvider,
	input: ConfirmationInput
): Promise<string> {
	return provider.send(await confirmationMessage(input));
}
