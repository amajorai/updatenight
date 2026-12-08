/**
 * The newsletter's sender: Resend, through the client packages/email makes
 * for every sender of Update Night (packages/email/src/resend.ts).
 *
 * Each email goes with its idempotency key (the delivery id), so a run that
 * dies between the handover and the answer can send the same email again
 * and Resend does not deliver it twice. The answer is sorted into what the
 * send loop does next: a refused key or sender stops the send, a refused
 * email fails that one reader, anything else is tried again.
 */
import {
	type ResendClient,
	type ResendSendError,
	resendClient,
} from "@updatenight/email/resend";
import { listHeaderFault } from "./list-headers.ts";
import {
	type NewsletterMessage,
	type NewsletterProvider,
	ProviderAnswerLostError,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
	ProviderUnavailableError,
} from "./provider.ts";

const SEND_TIMEOUT_MS = 20_000;
/** Resend keeps an idempotency key for 24 hours and takes up to 256 characters. */
const MAX_IDEMPOTENCY_KEY_LENGTH = 256;
const RATE_LIMIT_TRIES = 5;
const DEFAULT_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_SERVER_ERROR = 500;
const ADDRESS_RE = /^[^\s@<>"',;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
/** Resend's error names are lower case words and underscores. */
const ERROR_NAME_RE = /^[A-Za-z_]{1,60}$/;

/**
 * Error names that say the key, the account or the sending domain is
 * refused: every other email would be refused the same way.
 */
const KEY_ERRORS = new Set([
	"missing_api_key",
	"invalid_api_key",
	"restricted_api_key",
	"invalid_from_address",
	"daily_quota_exceeded",
	"monthly_quota_exceeded",
]);
/** The same key came with another body: the email was taken before. */
const DUPLICATE_ERRORS = new Set(["invalid_idempotent_request"]);
/** Worth another try: busy, rate limited or down. */
const RETRY_ERRORS = new Set([
	"rate_limit_exceeded",
	"concurrent_idempotent_requests",
	"application_error",
	"internal_server_error",
]);

export interface ResendProviderOptions {
	apiKey: string;
	/** The client; left out, packages/email makes one for the key. */
	client?: ResendClient;
	/** Waits between tries; the tests pass one that does not wait. */
	sleep?: (ms: number) => Promise<void>;
	/** How long one request may take; the tests pass a short time. */
	timeoutMs?: number;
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

/** The error name for a message: Resend's code, never its text (it may quote the address). */
function codeOf(error: ResendSendError): string {
	return ERROR_NAME_RE.test(error.name ?? "") ? error.name : "an error";
}

/** The wait before try `attempt + 1`: doubling from one second. */
export function retryDelay(attempt: number): number {
	return Math.min(DEFAULT_RETRY_MS * 2 ** (attempt - 1), MAX_RETRY_MS);
}

/** What the send loop makes of one refused handover. */
export function errorOfAnswer(error: ResendSendError): Error {
	const code = codeOf(error);
	const status = error.statusCode ?? 0;
	if (DUPLICATE_ERRORS.has(code)) {
		return new ProviderDuplicateError();
	}
	if (
		KEY_ERRORS.has(code) ||
		status === HTTP_UNAUTHORIZED ||
		status === HTTP_FORBIDDEN
	) {
		return new ProviderKeyError(
			`Resend refused the key or the sending domain (${code})`
		);
	}
	if (RETRY_ERRORS.has(code) || status >= HTTP_SERVER_ERROR) {
		return new ProviderUnavailableError(`Resend answered ${code}`);
	}
	// Any other refusal is about this one message (an address or a field
	// it does not take): trying again changes nothing.
	return new ProviderRejectError(`Resend answered ${code}`);
}

export class ResendNewsletterProvider implements NewsletterProvider {
	readonly name = "resend";
	private readonly client: ResendClient;
	private readonly sleep: (ms: number) => Promise<void>;
	private readonly timeoutMs: number;

	constructor(options: ResendProviderOptions) {
		const apiKey = options.apiKey.trim();
		if (!apiKey) {
			throw new Error("The newsletter has no provider key");
		}
		this.client = options.client ?? resendClient(apiKey);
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

	/** One handover: the email id, or the error Resend answered. */
	private async handOver(
		message: NewsletterMessage
	): Promise<{ id: string } | { error: ResendSendError }> {
		let answer: Awaited<ReturnType<ResendClient["emails"]["send"]>>;
		try {
			const sent = await withinTime(
				this.client.emails.send(
					{
						from: message.from,
						to: message.to,
						replyTo: message.replyTo,
						subject: message.subject,
						text: message.text,
						html: message.html,
						headers: message.headers,
					},
					{ idempotencyKey: message.idempotencyKey }
				),
				this.timeoutMs
			);
			if (sent === TIMED_OUT) {
				// The wait ended, not the request: Resend may have taken it.
				throw new ProviderAnswerLostError("Resend did not answer in time");
			}
			answer = sent;
		} catch (error) {
			if (error instanceof ProviderAnswerLostError) {
				throw error;
			}
			// The cause may hold the request, and the request holds the key.
			throw new ProviderUnavailableError("Resend could not be reached");
		}
		if (answer.error) {
			return { error: answer.error as ResendSendError };
		}
		const id = answer.data?.id;
		if (!id) {
			// Resend took the request. A later try with the same key answers
			// the first id.
			throw new ProviderAnswerLostError("Resend gave no email id");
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
			const error = errorOfAnswer(answer.error);
			const retry =
				error instanceof ProviderUnavailableError &&
				codeOf(answer.error) === "rate_limit_exceeded";
			if (!retry) {
				throw error;
			}
			if (attempt >= RATE_LIMIT_TRIES) {
				throw new ProviderUnavailableError("Resend keeps answering 429");
			}
			await this.sleep(retryDelay(attempt));
		}
	}
}
