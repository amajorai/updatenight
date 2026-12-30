/**
 * The newsletter's sender: useSend, the self-hosted instance every mail of
 * Update Night goes through (packages/email/src/provider.ts). Never Resend.
 * One POST per email to `/api/v1/emails`.
 *
 * Each email goes with its idempotency key (the delivery id), so a run that
 * dies between the handover and the answer can send the same email again
 * and useSend does not deliver it twice: the same key with the same body
 * answers the first email id. The answer is sorted into what the send loop
 * does next: a refused key or sender stops the send, a refused email fails
 * that one reader, anything else is tried again.
 *
 * useSend allows 2 requests a second for the whole team, so a 429 is waited
 * out (Retry-After, capped, or a doubling wait) a few times before the email
 * is left for the next run.
 */
import { createHash } from "node:crypto";
import { listHeaderFault } from "./list-headers.ts";
import {
	type NewsletterMessage,
	type NewsletterProvider,
	ProviderAnswerLostError,
	ProviderBusyError,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
	ProviderUnavailableError,
} from "./provider.ts";

/** The self-hosted useSend instance, used when USESEND_URL is not set. */
export const DEFAULT_USESEND_URL = "https://send.amajor.ai";
const EMAILS_PATH = "/api/v1/emails";
const SEND_TIMEOUT_MS = 20_000;
/** useSend takes an idempotency key of up to 256 characters for 24 hours. */
const MAX_IDEMPOTENCY_KEY_LENGTH = 256;
const MAX_PROVIDER_ID_LENGTH = 200;
const RATE_LIMIT_TRIES = 5;
const DEFAULT_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;
const TRAILING_SLASHES = /\/+$/;
const ADDRESS_RE = /^[^\s@<>"',;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
/** useSend's error codes are upper case words and underscores. */
const ERROR_CODE_RE = /^[A-Z_]{1,60}$/;
/**
 * A 409 while the first request with the key is still being worked on.
 * useSend answers NOT_UNIQUE for it too; only the message tells it apart
 * from a key that was used for another body.
 */
const IN_PROGRESS_RE = /in progress/i;

export interface UseSendResponse {
	headers?: { get(name: string): string | null };
	json(): Promise<unknown>;
	ok: boolean;
	status: number;
}

export interface UseSendRequest {
	body: string;
	headers: Record<string, string>;
	method: "POST";
	signal?: AbortSignal;
}

/** The one network call of the provider; the tests pass a fake. */
export type UseSendPost = (
	url: string,
	init: UseSendRequest
) => Promise<UseSendResponse>;

const networkPost: UseSendPost = (url, init) => fetch(url, init);

export interface UseSendProviderOptions {
	apiKey: string;
	post?: UseSendPost;
	/** Waits between tries; the tests pass one that does not wait. */
	sleep?: (ms: number) => Promise<void>;
	/** How long one request may take; the tests pass a short time. */
	timeoutMs?: number;
	/** The useSend address (USESEND_URL); blank means the default. */
	url?: string;
}

/** What useSend answered for a refused email. */
export interface UseSendRefusal {
	/** NOT_UNIQUE, RATE_LIMITED and so on, or "an error". */
	code: string;
	inProgress: boolean;
	retryAfterMs: number | null;
	status: number;
}

const realSleep = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

const TIMED_OUT = Symbol("timed out");

/** The promise's value, or TIMED_OUT when it takes longer than `ms`. */
async function withinTime<T>(
	promise: Promise<T>,
	ms: number
): Promise<T | typeof TIMED_OUT> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<typeof TIMED_OUT>((resolve) => {
		timer = setTimeout(() => resolve(TIMED_OUT), ms);
	});
	try {
		return await Promise.race([promise, late]);
	} finally {
		clearTimeout(timer);
	}
}

/** The full send address for a useSend address (blank means the default). */
export function emailsUrlOfUseSend(url?: string): string {
	const base = (url?.trim() || DEFAULT_USESEND_URL).replace(
		TRAILING_SLASHES,
		""
	);
	return `${base}${EMAILS_PATH}`;
}

/**
 * The key sent to useSend. The delivery id is not secret, but the key is
 * hashed as packages/email does, so the two senders never share a key.
 */
export function idempotencyKeyForUseSend(key: string): string {
	return `updatenight-newsletter-v1:${createHash("sha256").update(key).digest("hex")}`;
}

/** The wait before try `attempt + 1`, doubling from one second. */
export function retryDelay(attempt: number): number {
	return Math.min(DEFAULT_RETRY_MS * 2 ** (attempt - 1), MAX_RETRY_MS);
}

/** Retry-After in milliseconds (seconds or a date), capped, or null. */
function retryAfterOf(response: UseSendResponse): number | null {
	const header = response.headers?.get("retry-after");
	if (!header) {
		return null;
	}
	const seconds = Number(header);
	const ms = Number.isFinite(seconds)
		? seconds * 1000
		: Date.parse(header) - Date.now();
	if (!Number.isFinite(ms) || ms < 0) {
		return null;
	}
	return Math.min(ms, MAX_RETRY_MS);
}

/**
 * The code and whether the key is still being worked on, from an error
 * body. Only the code and the one phrase are read: the message may quote
 * the address, and nothing of it is kept.
 */
async function refusalOf(response: UseSendResponse): Promise<UseSendRefusal> {
	let code = "an error";
	let inProgress = false;
	try {
		const body = (await response.json()) as {
			code?: unknown;
			error?: unknown;
			message?: unknown;
		} | null;
		const error =
			body?.error && typeof body.error === "object"
				? (body.error as { code?: unknown; message?: unknown })
				: body;
		if (typeof error?.code === "string" && ERROR_CODE_RE.test(error.code)) {
			code = error.code;
		}
		let message = "";
		if (typeof error?.message === "string") {
			message = error.message;
		} else if (typeof body?.error === "string") {
			message = body.error;
		}
		inProgress = IN_PROGRESS_RE.test(message);
	} catch {
		// An answer without a body is sorted by its status alone.
	}
	return {
		code,
		inProgress,
		retryAfterMs: retryAfterOf(response),
		status: response.status,
	};
}

/** What the send loop makes of one refused handover. */
export function errorOfAnswer(refusal: UseSendRefusal): Error {
	const { code, status } = refusal;
	if (status === HTTP_CONFLICT) {
		// The same key is still being worked on: ask again later, the key
		// keeps it to one email. Any other 409 is the key of an email
		// useSend took before, so it must never go again.
		return refusal.inProgress
			? new ProviderAnswerLostError("useSend is still working on this email")
			: new ProviderDuplicateError();
	}
	if (status === HTTP_UNAUTHORIZED || status === HTTP_FORBIDDEN) {
		return new ProviderKeyError(
			`useSend refused the key or the sending domain (${status})`
		);
	}
	if (status === HTTP_TOO_MANY || status >= HTTP_SERVER_ERROR) {
		return new ProviderUnavailableError(`useSend answered ${status}`);
	}
	// Any other refusal is about this one message (an address or a field
	// it does not take): trying again changes nothing.
	return new ProviderRejectError(`useSend answered ${status} (${code})`);
}

export class UseSendNewsletterProvider implements NewsletterProvider {
	readonly name = "usesend";
	private readonly apiKey: string;
	private readonly endpoint: string;
	private readonly post: UseSendPost;
	private readonly sleep: (ms: number) => Promise<void>;
	private readonly timeoutMs: number;

	constructor(options: UseSendProviderOptions) {
		const apiKey = options.apiKey.trim();
		if (!apiKey) {
			throw new Error("The newsletter has no provider key");
		}
		this.apiKey = apiKey;
		this.endpoint = emailsUrlOfUseSend(options.url);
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
		const headerFault = listHeaderFault(message.headers);
		if (headerFault) {
			throw new ProviderRejectError(headerFault);
		}
		const key = message.idempotencyKey;
		if (!key || key.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
			throw new ProviderRejectError(
				"The message has no usable idempotency key"
			);
		}
	}

	private request(message: NewsletterMessage): UseSendRequest {
		return {
			method: "POST",
			headers: {
				Authorization: `Bearer ${this.apiKey}`,
				"Content-Type": "application/json",
				"Idempotency-Key": idempotencyKeyForUseSend(message.idempotencyKey),
			},
			body: JSON.stringify({
				from: message.from,
				to: message.to,
				replyTo: message.replyTo,
				subject: message.subject,
				text: message.text,
				html: message.html,
				headers: message.headers,
			}),
			signal: AbortSignal.timeout(this.timeoutMs),
		};
	}

	/** One handover: the email id, or what useSend refused. */
	private async handOver(
		message: NewsletterMessage
	): Promise<{ id: string } | { refusal: UseSendRefusal }> {
		let response: UseSendResponse;
		try {
			const sent = await withinTime(
				this.post(this.endpoint, this.request(message)),
				this.timeoutMs
			);
			if (sent === TIMED_OUT) {
				// The wait ended, not the request: useSend may have taken it.
				throw new ProviderAnswerLostError("useSend did not answer in time");
			}
			response = sent;
		} catch (error) {
			if (error instanceof ProviderAnswerLostError) {
				throw error;
			}
			if (error instanceof Error && error.name === "TimeoutError") {
				throw new ProviderAnswerLostError("useSend did not answer in time");
			}
			// The cause may hold the request, and the request holds the key.
			throw new ProviderUnavailableError("useSend could not be reached");
		}
		if (!response.ok) {
			return { refusal: await refusalOf(response) };
		}
		const body = (await response.json().catch(() => null)) as {
			emailId?: unknown;
		} | null;
		const id = body?.emailId;
		if (typeof id !== "string" || !id || id.length > MAX_PROVIDER_ID_LENGTH) {
			// useSend took the request. A later try with the same key answers
			// the first id.
			throw new ProviderAnswerLostError("useSend gave no email id");
		}
		return { id };
	}

	async send(message: NewsletterMessage): Promise<string> {
		this.assertMaySend(message);
		for (let attempt = 1; ; attempt++) {
			const answer = await this.handOver(message);
			if ("id" in answer) {
				return answer.id;
			}
			const error = errorOfAnswer(answer.refusal);
			if (answer.refusal.status !== HTTP_TOO_MANY) {
				throw error;
			}
			if (attempt >= RATE_LIMIT_TRIES) {
				throw new ProviderBusyError("useSend keeps answering 429");
			}
			await this.sleep(answer.refusal.retryAfterMs ?? retryDelay(attempt));
		}
	}
}
