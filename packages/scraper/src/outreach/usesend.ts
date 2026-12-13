/**
 * The self-hosted useSend client for outreach (never Resend), built on
 * useSend's public API (usesend/useSend, apps/web/src/server/public-api):
 * POST /api/v1/emails with a Bearer key and GET /api/v1/emails/{id}.
 * Plain text only: no html part, so nothing can carry a pixel or a
 * rewritten link. useSend signs its webhooks with HMAC-SHA256 over
 * "{timestamp}.{body}" (X-UseSend-Timestamp in ms, X-UseSend-Signature
 * "v1=" + hex), keyed with the whole "whsec_..." secret.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const SEND_TIMEOUT_MS = 20_000;
const WEBHOOK_TOLERANCE_MS = 5 * 60 * 1000;
const SIGNATURE_PREFIX = "v1=";
const TRAILING_SLASHES_RE = /\/+$/;
/** A base URL given with its API path still works. */
const API_SUFFIX_RE = /\/api(?:\/v1)?$/;

export interface OutgoingEmail {
	from: string;
	headers: Record<string, string>;
	/** A stable key so a retried request never sends twice. */
	idempotencyKey: string;
	/** The useSend id of the email this one follows up, for threading. */
	inReplyToId: string | null;
	replyTo: string;
	subject: string;
	text: string;
	to: string;
}

export interface MailProvider {
	/** The provider's latest status of a sent email, upper case. */
	latestStatus(providerId: string): Promise<string | null>;
	send(email: OutgoingEmail): Promise<{ providerId: string }>;
}

export class UseSendError extends Error {
	readonly code: string;
	readonly status: number;
	constructor(status: number, code: string, message: string) {
		super(`useSend ${status} ${code}: ${message}`);
		this.name = "UseSendError";
		this.status = status;
		this.code = code;
	}
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

async function errorFrom(response: Response): Promise<UseSendError> {
	const body = (await response.json().catch(() => null)) as {
		error?: { code?: string; message?: string };
	} | null;
	return new UseSendError(
		response.status,
		body?.error?.code ?? "UNKNOWN",
		body?.error?.message ?? response.statusText
	);
}

/** A useSend provider. `baseUrl` is the self-hosted origin. */
export function createUseSendProvider(options: {
	apiKey: string;
	baseUrl: string;
	fetchImpl?: FetchLike;
}): MailProvider {
	const base = new URL(options.baseUrl).href
		.replace(TRAILING_SLASHES_RE, "")
		.replace(API_SUFFIX_RE, "");
	const doFetch: FetchLike = options.fetchImpl ?? fetch;
	const auth = { Authorization: `Bearer ${options.apiKey}` };
	return {
		async send(email) {
			const response = await doFetch(`${base}/api/v1/emails`, {
				method: "POST",
				headers: {
					...auth,
					"Content-Type": "application/json",
					"Idempotency-Key": email.idempotencyKey,
				},
				body: JSON.stringify({
					to: email.to,
					from: email.from,
					replyTo: email.replyTo,
					subject: email.subject,
					text: email.text,
					headers: email.headers,
					...(email.inReplyToId ? { inReplyToId: email.inReplyToId } : {}),
				}),
				signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
			});
			if (!response.ok) {
				throw await errorFrom(response);
			}
			const body = (await response.json()) as { emailId?: unknown };
			if (typeof body.emailId !== "string" || body.emailId === "") {
				throw new UseSendError(response.status, "NO_ID", "no emailId");
			}
			return { providerId: body.emailId };
		},
		async latestStatus(providerId) {
			const response = await doFetch(
				`${base}/api/v1/emails/${encodeURIComponent(providerId)}`,
				{
					method: "GET",
					headers: auth,
					signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
				}
			);
			if (!response.ok) {
				throw await errorFrom(response);
			}
			const body = (await response.json()) as {
				emailEvents?: { createdAt?: string; status?: string }[];
			};
			const events = [...(body.emailEvents ?? [])].sort((a, b) =>
				(a.createdAt ?? "").localeCompare(b.createdAt ?? "")
			);
			return events.at(-1)?.status?.toUpperCase() ?? null;
		},
	};
}

/** True when a useSend webhook's signature and timestamp are good. */
export function verifyUseSendSignature(input: {
	body: string;
	now: number;
	secret: string;
	signature: string | null;
	timestamp: string | null;
}): boolean {
	const { signature, timestamp } = input;
	if (!(signature?.startsWith(SIGNATURE_PREFIX) && timestamp)) {
		return false;
	}
	const sentAt = Number(timestamp);
	if (
		!Number.isFinite(sentAt) ||
		Math.abs(input.now - sentAt) > WEBHOOK_TOLERANCE_MS
	) {
		return false;
	}
	const expected = createHmac("sha256", input.secret)
		.update(`${timestamp}.${input.body}`)
		.digest("hex");
	const given = signature.slice(SIGNATURE_PREFIX.length);
	const a = Buffer.from(expected, "utf8");
	const b = Buffer.from(given, "utf8");
	return a.length === b.length && timingSafeEqual(a, b);
}
