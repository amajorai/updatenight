/**
 * The email provider seam of the newsletter. One provider delivers: useSend
 * (provider-usesend.ts), never Resend, and only to readers who confirmed
 * their address (the send loop picks them). The tests
 * pass a fake. Outside production the outbox provider (provider-outbox.ts)
 * writes each email to a folder instead.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	NEWSLETTER_USESEND_KEY_ENV,
	newsletterProviderKey,
	newsletterProviderUrl,
} from "./config.ts";
import { OutboxNewsletterProvider } from "./provider-outbox.ts";
import { UseSendNewsletterProvider } from "./provider-usesend.ts";

export interface NewsletterMessage {
	from: string;
	/** List-Unsubscribe and List-Unsubscribe-Post (one-click, RFC 8058). */
	headers: Record<string, string>;
	html: string;
	/**
	 * One email, one key: a repeated request for the same email is not
	 * delivered twice. The send loop uses the delivery id.
	 */
	idempotencyKey: string;
	replyTo: string;
	subject: string;
	text: string;
	to: string;
}

export interface NewsletterProvider {
	/** Stored on the delivery row. */
	readonly name: string;
	/** Hands the message over and returns the provider's message id. */
	send(message: NewsletterMessage): Promise<string>;
}

/** The provider will not take this one email, whatever is tried again. */
export class ProviderRejectError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ProviderRejectError";
	}
}

/**
 * The provider refused the key or the sending domain (401 or 403). Every
 * other email would be refused the same way, so a send stops at the first.
 */
export class ProviderKeyError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ProviderKeyError";
	}
}

/**
 * The provider already has an email with this idempotency key (useSend's
 * 409 NOT_UNIQUE for a key used with another body). The key is the delivery id, so the email was handed over
 * before, by a run that stopped before it wrote down the answer. It must
 * never be sent again.
 */
export class ProviderDuplicateError extends Error {
	constructor() {
		super("The email provider already took this email");
		this.name = "ProviderDuplicateError";
	}
}

/**
 * The provider could not be reached or failed; the email may be tried again.
 * When it may have taken the email all the same, the error is the
 * ProviderAnswerLostError below.
 */
export class ProviderUnavailableError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ProviderUnavailableError";
	}
}

/**
 * The provider kept answering "too many requests" and took nothing. It was
 * waited for and asked again already, so asking at once helps nobody.
 */
export class ProviderBusyError extends ProviderUnavailableError {
	constructor(message: string) {
		super(message);
		this.name = "ProviderBusyError";
	}
}

/**
 * The request went out and no answer says what the provider did with it: the
 * wait ended on the timeout, a success came without an email id, or the
 * provider is still working on an earlier request for the same email. The
 * email may be on its way. A try with the same idempotency key is safe; a
 * caller that counts emails must count this one.
 */
export class ProviderAnswerLostError extends ProviderUnavailableError {
	constructor(message: string) {
		super(message);
		this.name = "ProviderAnswerLostError";
	}
}

type Env = Record<string, string | undefined>;

/** NEWSLETTER_PROVIDER: "usesend" (the default) or "outbox" (development only). */
export const NEWSLETTER_PROVIDER_ENV = "NEWSLETTER_PROVIDER";
/** Where the outbox provider writes; the temp folder when unset. */
export const NEWSLETTER_OUTBOX_DIR_ENV = "NEWSLETTER_OUTBOX_DIR";
const OUTBOX_FOLDER = "updatenight-newsletter-outbox";

/**
 * Why no provider can be made from these settings, or null when one can.
 * The words are shown to an admin as they are.
 */
export function providerBlocker(env: Env = process.env): string | null {
	const choice = env[NEWSLETTER_PROVIDER_ENV]?.trim() || "usesend";
	if (choice === "outbox") {
		return env.NODE_ENV?.trim() === "production"
			? `${NEWSLETTER_PROVIDER_ENV}=outbox only works outside production`
			: null;
	}
	if (choice !== "usesend") {
		return `${NEWSLETTER_PROVIDER_ENV} must be usesend or outbox`;
	}
	return newsletterProviderKey(env)
		? null
		: `${NEWSLETTER_USESEND_KEY_ENV} is not set`;
}

/**
 * The provider the settings name, or null when there is none (see
 * providerBlocker for why). The outbox is refused in production, so a
 * setting left over from a test can never swallow real readers' mail.
 */
export function newsletterProvider(
	env: Env = process.env
): NewsletterProvider | null {
	if (providerBlocker(env)) {
		return null;
	}
	if (env[NEWSLETTER_PROVIDER_ENV]?.trim() === "outbox") {
		return new OutboxNewsletterProvider(
			env[NEWSLETTER_OUTBOX_DIR_ENV]?.trim() || join(tmpdir(), OUTBOX_FOLDER)
		);
	}
	return new UseSendNewsletterProvider({
		apiKey: newsletterProviderKey(env),
		url: newsletterProviderUrl(env),
	});
}
