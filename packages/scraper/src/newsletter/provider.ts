/**
 * The email provider seam of the newsletter. One provider delivers: useSend,
 * and only to readers who confirmed their address (the send loop picks
 * them). The tests pass a fake transport, so no test reaches a provider.
 * Outside production the outbox provider (provider-outbox.ts) writes each
 * email to a folder instead.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	emailIdOfUseSend,
	errorCodeOfUseSend,
	headersForUseSend,
	postToUseSend,
	type UseSendPostInit,
} from "@updatenight/email/usesend";
import {
	NewsletterConfigError,
	newsletterProviderKey,
	newsletterProviderUrl,
} from "./config.ts";
import { OutboxNewsletterProvider } from "./provider-outbox.ts";

const SEND_TIMEOUT_MS = 20_000;
/** useSend keeps an idempotency key for 24 hours and takes up to 256 characters. */
const MAX_IDEMPOTENCY_KEY_LENGTH = 256;
const RATE_LIMIT_TRIES = 5;
const DEFAULT_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
const MS_PER_SECOND = 1000;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;
const ADDRESS_RE = /^[^\s@<>"',;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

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
 * The provider already has an email with this idempotency key (409
 * NOT_UNIQUE). The key is the delivery id, so the email was handed over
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

/** One request to useSend, the shape every sender uses. */
export type HttpPostInit = UseSendPostInit;

export interface HttpPostResponse {
	headers: { get(name: string): string | null };
	json(): Promise<unknown>;
	ok: boolean;
	status: number;
}

/**
 * The request went out and no answer says what the provider did with it: the
 * wait ended on the timeout, or a 200 came without an email id. The email
 * may be on its way. A try with the same idempotency key is safe; a caller
 * that counts emails must count this one.
 */
export class ProviderAnswerLostError extends ProviderUnavailableError {
	constructor(message: string) {
		super(message);
		this.name = "ProviderAnswerLostError";
	}
}

/** The one network call of the provider; the tests pass a fake. */
export type HttpPost = (
	url: string,
	init: HttpPostInit
) => Promise<HttpPostResponse>;

const networkPost: HttpPost = postToUseSend;

export interface UseSendOptions {
	apiKey: string;
	/** `<USESEND_URL>/api/v1/emails` (newsletterProviderUrl). */
	emailsUrl: string;
	post?: HttpPost;
	/** Waits between tries; the tests pass one that does not wait. */
	sleep?: (ms: number) => Promise<void>;
	/** How long one request may take; the tests pass a short time. */
	timeoutMs?: number;
}

const realSleep = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/** The wait before try `attempt + 1` after a 429: Retry-After, else doubling. */
function retryDelay(response: HttpPostResponse, attempt: number): number {
	const seconds = Number(response.headers.get("retry-after") ?? "");
	const wait =
		Number.isFinite(seconds) && seconds > 0
			? seconds * MS_PER_SECOND
			: DEFAULT_RETRY_MS * 2 ** (attempt - 1);
	return Math.min(wait, MAX_RETRY_MS);
}

export class UseSendNewsletterProvider implements NewsletterProvider {
	readonly name = "usesend";
	private readonly apiKey: string;
	private readonly emailsUrl: string;
	private readonly post: HttpPost;
	private readonly sleep: (ms: number) => Promise<void>;
	private readonly timeoutMs: number;

	constructor(options: UseSendOptions) {
		const apiKey = options.apiKey.trim();
		if (!apiKey) {
			throw new Error("The newsletter has no provider key");
		}
		this.apiKey = apiKey;
		this.emailsUrl = options.emailsUrl;
		this.post = options.post ?? networkPost;
		this.sleep = options.sleep ?? realSleep;
		this.timeoutMs = options.timeoutMs ?? SEND_TIMEOUT_MS;
	}

	/** Throws for a message no provider should get. Makes no request. */
	private assertMaySend(message: NewsletterMessage): void {
		if (!ADDRESS_RE.test(message.to)) {
			throw new ProviderRejectError("The recipient is not one plain address");
		}
		if (!(message.from.trim() && message.subject.trim())) {
			throw new ProviderRejectError("The message has no sender or subject");
		}
		if (!message.headers["List-Unsubscribe"]) {
			throw new ProviderRejectError("The message has no unsubscribe header");
		}
		const key = message.idempotencyKey;
		if (!key || key.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
			throw new ProviderRejectError(
				"The message has no usable idempotency key"
			);
		}
	}

	private async request(body: string, key: string): Promise<HttpPostResponse> {
		const signal = AbortSignal.timeout(this.timeoutMs);
		try {
			return await this.post(this.emailsUrl, {
				method: "POST",
				headers: headersForUseSend(this.apiKey, key),
				body,
				signal,
			});
		} catch {
			// The cause may hold the request, and the request holds the key.
			if (signal.aborted) {
				// The wait ended, not the request: useSend may have taken it.
				throw new ProviderAnswerLostError("useSend did not answer in time");
			}
			throw new ProviderUnavailableError("useSend could not be reached");
		}
	}

	/** The email id of a 200 answer; without one the send is not confirmed. */
	private static async emailId(response: HttpPostResponse): Promise<string> {
		const id = await emailIdOfUseSend(response);
		if (!id) {
			// useSend took the request. A later try with the same key answers
			// the first id, or 409.
			throw new ProviderAnswerLostError("useSend gave no email id");
		}
		return id;
	}

	async send(message: NewsletterMessage): Promise<string> {
		this.assertMaySend(message);
		// One body for every try: useSend answers a repeated key with the
		// same body with the first email id, and a changed body with 409.
		const body = JSON.stringify({
			from: message.from,
			to: message.to,
			replyTo: message.replyTo,
			subject: message.subject,
			text: message.text,
			html: message.html,
			headers: message.headers,
		});
		for (let attempt = 1; ; attempt++) {
			const response = await this.request(body, message.idempotencyKey);
			if (response.ok) {
				return await UseSendNewsletterProvider.emailId(response);
			}
			if (response.status === HTTP_TOO_MANY) {
				if (attempt < RATE_LIMIT_TRIES) {
					await this.sleep(retryDelay(response, attempt));
					continue;
				}
				throw new ProviderUnavailableError("useSend keeps answering 429");
			}
			if (response.status === HTTP_CONFLICT) {
				throw new ProviderDuplicateError();
			}
			// The status with useSend's code, never its message: that may
			// quote the address.
			const code = await errorCodeOfUseSend(response);
			if (response.status >= HTTP_SERVER_ERROR) {
				throw new ProviderUnavailableError(`useSend answered ${code}`);
			}
			if (
				response.status === HTTP_UNAUTHORIZED ||
				response.status === HTTP_FORBIDDEN
			) {
				throw new ProviderKeyError(
					`useSend refused the key or the sending domain (${code})`
				);
			}
			// Any other 4xx is about this one message (a refused address, a
			// field it does not take): trying again changes nothing.
			throw new ProviderRejectError(`useSend answered ${code}`);
		}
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
	if (!newsletterProviderKey(env)) {
		return "no provider key is set";
	}
	try {
		newsletterProviderUrl(env);
	} catch (error) {
		if (error instanceof NewsletterConfigError) {
			return error.message;
		}
		throw error;
	}
	return null;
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
		emailsUrl: newsletterProviderUrl(env),
	});
}
