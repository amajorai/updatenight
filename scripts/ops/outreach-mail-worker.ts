/**
 * The Cloudflare Email Worker for replies to outreach mails. Email Routing
 * hands it each received mail. It posts the raw mail to the app, signed, and
 * forwards every mail to a fallback mailbox, so nothing is lost while the app
 * is down. Set-up: docs/ops/outreach-mail.md.
 *
 * It runs alone on Cloudflare, so it imports nothing. The headers, the size
 * limit and the signature are those of
 * packages/scraper/src/outreach/inbound-mail.ts; both tests hold the same
 * signed example. Only the default export: Cloudflare refuses other values.
 */

interface ReceivedMail {
	forward(to: string, headers?: Headers): Promise<unknown>;
	raw: ReadableStream<Uint8Array>;
}

interface WorkerEnv {
	/** The https origin of the API, without a path. */
	APP_URL?: string;
	/** A verified destination address of this Cloudflare account. */
	FALLBACK_ADDRESS?: string;
	/** The same value as on the server. */
	OUTREACH_INBOUND_SECRET?: string;
}

const MAIL_PATH = "/api/outreach/webhooks/mail";
/** The app refuses more. The text of a reply comes before its attachments. */
const MAX_MAIL_BYTES = 1024 * 1024;
const POST_TIMEOUT_MS = 15_000;
const POST_TRIES = 2;
const SERVER_ERROR = 500;

/** The first bytes of the mail, up to the limit. */
async function readStart(
	raw: ReadableStream<Uint8Array>
): Promise<Uint8Array<ArrayBuffer>> {
	const start = new Uint8Array(MAX_MAIL_BYTES);
	const reader = raw.getReader();
	let size = 0;
	let part = await reader.read();
	// Read to the end: the forward below needs the whole mail to be in.
	while (!part.done) {
		const kept = part.value.subarray(0, MAX_MAIL_BYTES - size);
		start.set(kept, size);
		size += kept.byteLength;
		part = await reader.read();
	}
	return start.slice(0, size);
}

/** HMAC-SHA256 over "<time>.<bytes>", in hex. */
async function signatureOf(
	secret: string,
	timestamp: string,
	mail: Uint8Array
): Promise<string> {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ hash: "SHA-256", name: "HMAC" },
		false,
		["sign"]
	);
	const head = encoder.encode(`${timestamp}.`);
	const signed = new Uint8Array(head.byteLength + mail.byteLength);
	signed.set(head);
	signed.set(mail, head.byteLength);
	const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
	return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function appAddress(env: WorkerEnv): string | null {
	const base = env.APP_URL?.trim() ?? "";
	return base.startsWith("https://") && URL.canParse(base)
		? new URL(MAIL_PATH, base).href
		: null;
}

/** One post to the app. A server error or no answer is worth another try. */
async function postOnce(
	url: string,
	secret: string,
	mail: Uint8Array<ArrayBuffer>
): Promise<"again" | "refused" | "stored"> {
	const timestamp = String(Date.now());
	try {
		const response = await fetch(url, {
			body: mail,
			headers: {
				"Content-Type": "message/rfc822",
				"X-Outreach-Signature": `v1=${await signatureOf(secret, timestamp, mail)}`,
				"X-Outreach-Timestamp": timestamp,
			},
			method: "POST",
			signal: AbortSignal.timeout(POST_TIMEOUT_MS),
		});
		if (response.ok) {
			return "stored";
		}
		console.error(`The app answered ${response.status}`);
		return response.status >= SERVER_ERROR ? "again" : "refused";
	} catch {
		console.error("The app did not answer");
		return "again";
	}
}

/** True once the app has the mail. */
async function postToApp(
	env: WorkerEnv,
	mail: Uint8Array<ArrayBuffer>,
	tries = POST_TRIES
): Promise<boolean> {
	const url = appAddress(env);
	const secret = env.OUTREACH_INBOUND_SECRET?.trim();
	if (!(url && secret)) {
		console.error("APP_URL or OUTREACH_INBOUND_SECRET is not set");
		return false;
	}
	const outcome = await postOnce(url, secret, mail);
	return outcome === "again" && tries > 1
		? postToApp(env, mail, tries - 1)
		: outcome === "stored";
}

/** True once the fallback mailbox has the mail. */
async function forwardMail(
	message: ReceivedMail,
	env: WorkerEnv,
	stored: boolean
): Promise<boolean> {
	const to = env.FALLBACK_ADDRESS?.trim();
	if (!to) {
		console.error("FALLBACK_ADDRESS is not set");
		return false;
	}
	try {
		// A filter in the mailbox can show the mails the app does not have.
		await message.forward(
			to,
			new Headers({ "X-Outreach-App": stored ? "stored" : "failed" })
		);
		return true;
	} catch {
		console.error("The mail was not forwarded");
		return false;
	}
}

export default {
	async email(message: ReceivedMail, env: WorkerEnv): Promise<void> {
		const stored = await postToApp(env, await readStart(message.raw));
		const forwarded = await forwardMail(message, env, stored);
		if (!(stored || forwarded)) {
			// Cloudflare answers the sending server with a passing error, so
			// it tries again later.
			throw new Error("Neither the app nor the fallback took the mail");
		}
	},
};
