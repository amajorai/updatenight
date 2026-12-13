/**
 * Amazon SNS message checks for the SES feeds (bounces, complaints and
 * received mail). Every message is verified against its signing
 * certificate before anything is written: the certificate must come from
 * an `sns.<region>.amazonaws.com` HTTPS URL, the topic must be one we
 * allow, and the signature must match the canonical string AWS signs.
 */
import { createVerify } from "node:crypto";

const CERT_HOST_RE = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;
const SUBSCRIBE_HOST_RE = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;
const CERT_PATH_RE = /\.pem$/;
const PEM_RE =
	/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\s*$/;
/** AWS signs with an hour of validity; older messages are replays. */
const MAX_AGE_MS = 60 * 60 * 1000;
const CERT_CACHE_LIMIT = 20;
const SIGNATURE_ALGORITHMS: Record<string, string> = {
	"1": "RSA-SHA1",
	"2": "RSA-SHA256",
};

export type SnsType =
	| "Notification"
	| "SubscriptionConfirmation"
	| "UnsubscribeConfirmation";

export interface SnsMessage {
	Message: string;
	MessageId: string;
	Signature: string;
	SignatureVersion: string;
	SigningCertURL: string;
	Subject?: string;
	SubscribeURL?: string;
	Timestamp: string;
	Token?: string;
	TopicArn: string;
	Type: SnsType;
}

export type CertFetcher = (url: string) => Promise<string>;

const SNS_TYPES = new Set<string>([
	"Notification",
	"SubscriptionConfirmation",
	"UnsubscribeConfirmation",
]);

function field(record: Record<string, unknown>, key: string): string | null {
	const value = record[key];
	return typeof value === "string" ? value : null;
}

/** Reads the posted body as an SNS message, or null when it is not one. */
export function parseSnsMessage(body: string): SnsMessage | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		return null;
	}
	if (typeof parsed !== "object" || parsed === null) {
		return null;
	}
	const record = parsed as Record<string, unknown>;
	const type = field(record, "Type");
	const required = [
		"Message",
		"MessageId",
		"Signature",
		"SignatureVersion",
		"SigningCertURL",
		"Timestamp",
		"TopicArn",
	] as const;
	if (!(type && SNS_TYPES.has(type))) {
		return null;
	}
	if (required.some((key) => field(record, key) === null)) {
		return null;
	}
	return {
		Type: type as SnsType,
		Message: field(record, "Message") ?? "",
		MessageId: field(record, "MessageId") ?? "",
		Signature: field(record, "Signature") ?? "",
		SignatureVersion: field(record, "SignatureVersion") ?? "",
		SigningCertURL: field(record, "SigningCertURL") ?? "",
		Timestamp: field(record, "Timestamp") ?? "",
		TopicArn: field(record, "TopicArn") ?? "",
		Subject: field(record, "Subject") ?? undefined,
		SubscribeURL: field(record, "SubscribeURL") ?? undefined,
		Token: field(record, "Token") ?? undefined,
	};
}

/** The exact string AWS signs, per message type. */
export function snsCanonicalString(message: SnsMessage): string {
	const keys: (keyof SnsMessage)[] =
		message.Type === "Notification"
			? ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"]
			: [
					"Message",
					"MessageId",
					"SubscribeURL",
					"Timestamp",
					"Token",
					"TopicArn",
					"Type",
				];
	let out = "";
	for (const key of keys) {
		const value = message[key];
		if (value !== undefined) {
			out += `${key}\n${value}\n`;
		}
	}
	return out;
}

/** True when the URL is an HTTPS SNS URL ending in .pem. */
export function isSnsCertUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			CERT_HOST_RE.test(url.hostname) &&
			CERT_PATH_RE.test(url.pathname) &&
			url.port === ""
		);
	} catch {
		return false;
	}
}

/** True when the URL is an HTTPS SNS URL, safe to open to confirm. */
export function isSnsSubscribeUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			SUBSCRIBE_HOST_RE.test(url.hostname) &&
			url.port === ""
		);
	} catch {
		return false;
	}
}

export type SnsVerdict =
	| { ok: true; message: SnsMessage }
	| { ok: false; reason: string };

/**
 * Verifies one SNS message. `fetchCert` reads the PEM through the
 * guarded fetcher; certificates are cached by URL.
 */
export function createSnsVerifier(options: {
	allowedTopics: readonly string[];
	fetchCert: CertFetcher;
}) {
	const cache = new Map<string, string>();

	async function certificate(url: string): Promise<string> {
		const cached = cache.get(url);
		if (cached) {
			return cached;
		}
		const pem = (await options.fetchCert(url)).trim();
		if (!PEM_RE.test(pem)) {
			throw new Error("The signing certificate is not a PEM certificate");
		}
		if (cache.size >= CERT_CACHE_LIMIT) {
			cache.clear();
		}
		cache.set(url, pem);
		return pem;
	}

	return async function verify(body: string, now: Date): Promise<SnsVerdict> {
		const message = parseSnsMessage(body);
		if (!message) {
			return { ok: false, reason: "not an SNS message" };
		}
		if (!options.allowedTopics.includes(message.TopicArn)) {
			return { ok: false, reason: "topic not allowed" };
		}
		if (!isSnsCertUrl(message.SigningCertURL)) {
			return { ok: false, reason: "bad certificate URL" };
		}
		const sentAt = Date.parse(message.Timestamp);
		if (
			!Number.isFinite(sentAt) ||
			Math.abs(now.getTime() - sentAt) > MAX_AGE_MS
		) {
			return { ok: false, reason: "stale message" };
		}
		const algorithm = SIGNATURE_ALGORITHMS[message.SignatureVersion] ?? null;
		if (!algorithm) {
			return { ok: false, reason: "unknown signature version" };
		}
		let pem: string;
		try {
			pem = await certificate(message.SigningCertURL);
		} catch {
			return { ok: false, reason: "certificate fetch failed" };
		}
		const verifier = createVerify(algorithm);
		verifier.update(snsCanonicalString(message), "utf8");
		let valid = false;
		try {
			valid = verifier.verify(pem, message.Signature, "base64");
		} catch {
			valid = false;
		}
		return valid
			? { ok: true, message }
			: { ok: false, reason: "bad signature" };
	};
}
