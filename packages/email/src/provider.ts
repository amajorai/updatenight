import { createHash } from "node:crypto";
import { serverStop } from "@updatenight/config/server-stop";
import { DEFAULT_FROM } from "./theme.ts";

/**
 * Transactional mail through the self-hosted useSend instance (the same
 * service Ryu uses). One POST per mail to `/api/v1/emails`, with a deadline per
 * try, retries with backoff and jitter on network errors, 5xx and 429, and an
 * idempotency key so a retried send is delivered once.
 *
 * useSend allows 2 requests a second for the whole team, shared by every
 * project, so a 429 is expected under load: it is retried after Retry-After
 * (capped) or the backoff. A 409 that says the first request with the key is
 * still in progress is asked again too: that is the mail of a try that took
 * longer than its deadline, and the key keeps it to one mail. No other 4xx is
 * retried; a 403 means the From address is outside the domain the key is
 * scoped to.
 *
 * Nothing secret is ever logged: no API key, no full address (only its
 * domain), no token, code or link. Log lines name the template.
 */

export const DEFAULT_USESEND_URL = "https://send.amajor.ai";

/** Deadline of one try, as AbortSignal.timeout. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** Tries per mail, the first one included. */
export const MAX_ATTEMPTS = 3;

/** First backoff; doubled per try, plus up to the same again as jitter. */
const BASE_BACKOFF_MS = 400;

/** The longest Retry-After this process waits inline. */
const MAX_RETRY_AFTER_MS = 5000;

/** The wait before asking again about a mail useSend is still working on. */
const IN_PROGRESS_WAIT_MS = 3000;

/** useSend tells this 409 from a key of another mail by its message only. */
const IN_PROGRESS_RE = /in progress/i;

const TRAILING_SLASH = /\/+$/;

export interface UseSendConfig {
	apiKey?: string;
	from?: string;
	replyTo?: string;
	url?: string;
}

export interface OutgoingEmail {
	/** Extra headers of the mail itself, such as List-Unsubscribe. */
	headers?: Record<string, string>;
	/** The HTML part; a plain text notice has none. */
	html?: string;
	/**
	 * A stable key for this one mail, for example `verify:<userId>:<hash>`.
	 * Never a raw token or link: it is hashed before it leaves the process, but
	 * it should not carry a secret in the first place.
	 */
	idempotencyKey: string;
	/** Where a reply to this one mail goes, instead of the config's replyTo. */
	replyTo?: string;
	subject: string;
	/** Template name, for logs. */
	template: string;
	text: string;
	to: string;
}

export type DeliveryResult =
	| { id: string | null; status: "sent" }
	| { reason: "no-api-key"; status: "skipped" };

export interface ProviderDeps {
	fetch?: (input: string, init: RequestInit) => Promise<Response>;
	log?: (line: string) => void;
	random?: () => number;
	sleep?: (ms: number) => Promise<void>;
	timeoutMs?: number;
}

/** A send that did not go through. The message names the template only. */
export class EmailDeliveryError extends Error {
	readonly attempts: number;
	readonly status: number | null;

	constructor(message: string, status: number | null, attempts: number) {
		super(message);
		this.name = "EmailDeliveryError";
		this.status = status;
		this.attempts = attempts;
	}
}

/** The domain part of an address, the only part of it that is ever logged. */
export function recipientDomain(address: string): string {
	const at = address.lastIndexOf("@");
	return at === -1 ? "(no domain)" : `@${address.slice(at + 1).toLowerCase()}`;
}

/** The key sent to useSend: a hash, so no raw identifier leaves the process. */
export function providerIdempotencyKey(key: string): string {
	return `updatenight-v1:${createHash("sha256").update(key).digest("hex")}`;
}

/** A stable caller key built from parts that may be secret (a URL, a token). */
export function stableKey(prefix: string, ...parts: string[]): string {
	const digest = createHash("sha256").update(parts.join("\n")).digest("hex");
	return `${prefix}:${digest.slice(0, 32)}`;
}

const defaultSleep = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Whether useSend is still working on an earlier try of the same mail. */
async function isInProgress(response: Response): Promise<boolean> {
	if (response.status !== 409) {
		return false;
	}
	try {
		return IN_PROGRESS_RE.test(await response.text());
	} catch {
		return false;
	}
}

async function mayTryAgain(response: Response): Promise<boolean> {
	return (
		response.status === 429 ||
		response.status >= 500 ||
		(await isInProgress(response))
	);
}

/** Retry-After in milliseconds (seconds or an HTTP date), capped, or null. */
function retryAfterMs(response: Response): number | null {
	const header = response.headers.get("retry-after");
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
	return Math.min(ms, MAX_RETRY_AFTER_MS);
}

function backoffMs(attempt: number, random: () => number): number {
	const base = BASE_BACKOFF_MS * 2 ** (attempt - 1);
	return Math.round(base + random() * base);
}

/** How long to wait after a try that may be made again. */
function waitMs(
	response: Response | undefined,
	attempt: number,
	random: () => number
): number {
	if (response?.status === 409) {
		return IN_PROGRESS_WAIT_MS;
	}
	return (response && retryAfterMs(response)) ?? backoffMs(attempt, random);
}

function errorKind(error: unknown): string {
	if (error instanceof Error) {
		return error.name === "TimeoutError" ? "timeout" : error.name;
	}
	return "error";
}

async function readMessageId(response: Response): Promise<string | null> {
	try {
		const body = (await response.json()) as { emailId?: unknown };
		return typeof body.emailId === "string" ? body.emailId : null;
	} catch {
		return null;
	}
}

interface TryOutcome {
	error?: string;
	response?: Response;
}

async function tryOnce(
	doFetch: NonNullable<ProviderDeps["fetch"]>,
	endpoint: string,
	init: RequestInit
): Promise<TryOutcome> {
	try {
		return { response: await doFetch(endpoint, init) };
	} catch (error) {
		return { error: errorKind(error) };
	}
}

interface UseSendRequest {
	body: string;
	endpoint: string;
	headers: Record<string, string>;
}

function buildRequest(
	email: OutgoingEmail,
	config: UseSendConfig & { apiKey: string }
): UseSendRequest {
	const base = (config.url || DEFAULT_USESEND_URL).replace(TRAILING_SLASH, "");
	const replyTo = email.replyTo || config.replyTo;
	return {
		body: JSON.stringify({
			from: config.from || DEFAULT_FROM,
			...(email.headers ? { headers: email.headers } : {}),
			...(email.html ? { html: email.html } : {}),
			subject: email.subject,
			text: email.text,
			to: email.to,
			...(replyTo ? { replyTo } : {}),
		}),
		endpoint: `${base}/api/v1/emails`,
		headers: {
			Authorization: `Bearer ${config.apiKey}`,
			"Content-Type": "application/json",
			"Idempotency-Key": providerIdempotencyKey(email.idempotencyKey),
		},
	};
}

function withDefaults(deps: ProviderDeps): Required<ProviderDeps> {
	return {
		fetch: deps.fetch ?? ((input, init) => fetch(input, init)),
		log: deps.log ?? ((line: string) => console.warn(line)),
		random: deps.random ?? Math.random,
		sleep: deps.sleep ?? defaultSleep,
		timeoutMs: deps.timeoutMs ?? REQUEST_TIMEOUT_MS,
	};
}

async function sendInTries(
	email: OutgoingEmail,
	config: UseSendConfig,
	deps: ProviderDeps
): Promise<DeliveryResult> {
	const { fetch: doFetch, log, random, sleep, timeoutMs } = withDefaults(deps);
	const where = `${email.template} to ${recipientDomain(email.to)}`;
	if (!config.apiKey) {
		log(`[email] USESEND_API_KEY is not set; skipped ${where}`);
		return { reason: "no-api-key", status: "skipped" };
	}
	const { body, endpoint, headers } = buildRequest(email, {
		...config,
		apiKey: config.apiKey,
	});

	let lastStatus: number | null = null;
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
		const { error, response } = await tryOnce(doFetch, endpoint, {
			body,
			headers,
			method: "POST",
			signal: AbortSignal.timeout(timeoutMs),
		});
		if (response?.ok) {
			return { id: await readMessageId(response), status: "sent" };
		}
		if (response && !(await mayTryAgain(response))) {
			log(`[email] useSend refused ${where} (${response.status})`);
			throw new EmailDeliveryError(
				`useSend refused the ${email.template} email (${response.status})`,
				response.status,
				attempt
			);
		}
		lastStatus = response?.status ?? null;
		const reason = response ? String(response.status) : error;
		if (attempt === MAX_ATTEMPTS) {
			log(`[email] ${where} failed after ${attempt} tries (${reason})`);
			break;
		}
		log(`[email] ${where} try ${attempt} failed (${reason}); retrying`);
		await sleep(waitMs(response, attempt, random));
	}
	throw new EmailDeliveryError(
		`The ${email.template} email could not be sent after ${MAX_ATTEMPTS} tries`,
		lastStatus,
		MAX_ATTEMPTS
	);
}

/**
 * Send one mail. Resolves with the provider's message id, or with "skipped"
 * when no API key is configured (one redacted log line, never a throw).
 * Throws EmailDeliveryError when useSend refuses the mail or every try fails.
 * A server that stops waits for it, so a release never cuts a mail off.
 */
export function sendWithUseSend(
	email: OutgoingEmail,
	config: UseSendConfig,
	deps: ProviderDeps = {}
): Promise<DeliveryResult> {
	return serverStop.hold("mail", () => sendInTries(email, config, deps));
}
