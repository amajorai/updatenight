/**
 * The email that asks a new reader to confirm their address (double
 * opt-in). Plain and short, one button. Nothing else is sent to an address
 * before it is confirmed. The HTML is the shared confirm template of
 * packages/email; the plain text says the same words.
 *
 * It carries an unsubscribe link and header like every other email of the
 * list: whoever gets it without having asked can stop it in one click, and
 * the provider refuses a message without one.
 *
 * A reader who gets the digest already and whose account asks for it gets
 * other words (`connect`): what the link does, and that their subscription
 * stays as it is. That email shows no link that ends the subscription. The
 * header stays, for the provider and the mail program.
 */
import {
	CONFIRM_TOKEN_DAYS,
	type NewsletterTokenKeys,
	signConfirmToken,
	signManageToken,
} from "@updatenight/db/newsletter-tokens";
import {
	CONNECT_COPY,
	renderNewsletterConnectHtml,
} from "@updatenight/email/templates/newsletter/connect";
import { renderNewsletterConfirmHtml } from "@updatenight/email/templates/newsletter-confirm";
import { type NewsletterSettings, SENDER_LINE } from "./config.ts";
import {
	confirmUrl,
	oneClickUnsubscribeUrl,
	unsubscribePageUrl,
} from "./links.ts";
import { unsubscribeHeaders } from "./list-headers.ts";
import {
	type NewsletterMessage,
	type NewsletterProvider,
	ProviderAnswerLostError,
	ProviderBusyError,
	ProviderDuplicateError,
	ProviderUnavailableError,
} from "./provider.ts";

export const CONFIRM_SUBJECT = "Confirm your Update Night subscription";

export interface ConfirmationInput {
	/** The reader is active already: the email connects them to an account. */
	connect?: boolean;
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

function connectTextOf(connect: string): string {
	return [
		CONNECT_COPY.body,
		"",
		`${CONNECT_COPY.button}: ${connect}`,
		"",
		CONNECT_COPY.linkLife(CONFIRM_TOKEN_DAYS),
		"",
		CONNECT_COPY.ignore,
		"",
		SENDER_LINE,
	].join("\n");
}

/** The words of one email, for a new reader or for an active one. */
async function wordsOf(
	input: ConfirmationInput,
	confirm: string,
	manage: string
): Promise<Pick<NewsletterMessage, "html" | "subject" | "text">> {
	const { siteUrl } = input.settings;
	if (input.connect) {
		return {
			subject: CONNECT_COPY.subject,
			text: connectTextOf(confirm),
			html: await renderNewsletterConnectHtml({
				connectUrl: confirm,
				days: CONFIRM_TOKEN_DAYS,
				siteUrl,
			}),
		};
	}
	const unsubscribe = unsubscribePageUrl(input.settings, manage);
	return {
		subject: CONFIRM_SUBJECT,
		text: textOf(confirm, unsubscribe),
		html: await renderNewsletterConfirmHtml({
			confirmUrl: confirm,
			days: CONFIRM_TOKEN_DAYS,
			siteUrl,
			unsubscribeUrl: unsubscribe,
		}),
	};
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
	const words = await wordsOf(input, confirm, manage);
	return {
		from: settings.from,
		replyTo: settings.replyTo,
		to: input.to,
		...words,
		headers: unsubscribeHeaders(oneClickUnsubscribeUrl(settings, manage)),
		// One key per reader and send time: a retried request of the same
		// email is not delivered twice, a later one is a new email.
		idempotencyKey: `newsletter-confirm-${subscriberId}-${now.getTime()}`,
	};
}

/**
 * Whether one more try may help: the connection dropped, no answer came, or
 * the provider failed. Not when it refused, and not when it is busy.
 */
function mayTryAgain(error: unknown): error is ProviderUnavailableError {
	return (
		error instanceof ProviderUnavailableError &&
		!(error instanceof ProviderBusyError)
	);
}

/**
 * Hands the confirmation email of one reader to the provider, and once more
 * when the first try got no answer it can use. Both tries are the same
 * message with the same idempotency key, so a provider that took the first
 * answers its id and delivers nothing twice (provider-usesend.ts).
 *
 * Throws ProviderAnswerLostError whenever one of the tries may have been
 * taken, so the caller counts the email.
 */
export async function sendConfirmation(
	provider: NewsletterProvider,
	input: ConfirmationInput
): Promise<string> {
	const message = await confirmationMessage(input);
	let first: ProviderUnavailableError;
	try {
		return await provider.send(message);
	} catch (error) {
		if (!mayTryAgain(error)) {
			throw error;
		}
		first = error;
	}
	console.warn(
		`[newsletter] a confirmation email failed, trying once more: ${first.name}`
	);
	try {
		return await provider.send(message);
	} catch (error) {
		if (first instanceof ProviderAnswerLostError) {
			throw first;
		}
		if (error instanceof ProviderDuplicateError) {
			throw new ProviderAnswerLostError("The first try was taken");
		}
		throw error;
	}
}
