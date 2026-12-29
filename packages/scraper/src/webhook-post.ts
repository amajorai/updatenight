/**
 * The one request of an event webhook: a POST to an address a member typed.
 * It passes the guard of bulk/guarded-fetch.ts (https on port 443, a public
 * host, every DNS answer public) and the socket is pinned to the address that
 * passed, so a second DNS answer cannot point it at this server's network.
 * No redirect is followed, and the answer is dropped after its status line:
 * its body is never read.
 */
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import {
	type PinnedTarget,
	type ResolveTarget,
	resolvePinnedTarget,
} from "./bulk/guarded-fetch.ts";
import { pinnedLookup } from "./component-libraries-fetch.ts";

/** One try, from the DNS lookup to the status of the answer. */
export const WEBHOOK_TIMEOUT_MS = 10_000;
const BRACKETS_RE = /^\[|\]$/g;

export interface WebhookPost {
	body: string;
	headers: Record<string, string>;
	url: string;
}

/** Sends one POST to a checked address; answers with the HTTP status. */
export type SendWebhook = (
	target: PinnedTarget,
	post: WebhookPost,
	signal: AbortSignal
) => Promise<number>;

export interface WebhookPostDeps {
	resolve?: ResolveTarget;
	send?: SendWebhook;
	timeoutMs?: number;
}

/** A DNS lookup takes no signal, so the wait for it ends here. */
function orAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
	return new Promise((resolve, reject) => {
		signal.addEventListener("abort", () => reject(signal.reason), {
			once: true,
		});
		work.then(resolve, reject);
	});
}

function sendToPinned(
	target: PinnedTarget,
	post: WebhookPost,
	signal: AbortSignal
): Promise<number> {
	return new Promise((resolve, reject) => {
		const hostname = target.url.hostname.replace(BRACKETS_RE, "");
		const body = Buffer.from(post.body, "utf8");
		const outgoing = httpsRequest(
			target.url,
			{
				// A socket of its own: a kept one may belong to another address.
				agent: false,
				headers: { ...post.headers, "content-length": String(body.byteLength) },
				lookup: pinnedLookup(target.address),
				method: "POST",
				signal,
				...(isIP(hostname) ? {} : { servername: hostname }),
			},
			(response) => {
				// Dropping the answer halfway can still raise an error.
				response.on("error", () => undefined);
				resolve(response.statusCode ?? 0);
				response.destroy();
			}
		);
		outgoing.on("error", reject);
		outgoing.end(body);
	});
}

/**
 * Sends `post` and answers with the HTTP status, whatever it is: a redirect
 * is an answer too. Throws when the address is not allowed or nothing
 * answered in time.
 */
export async function postWebhook(
	post: WebhookPost,
	deps: WebhookPostDeps = {}
): Promise<number> {
	const signal = AbortSignal.timeout(deps.timeoutMs ?? WEBHOOK_TIMEOUT_MS);
	const target = await orAbort(
		(deps.resolve ?? resolvePinnedTarget)(post.url),
		signal
	);
	return await orAbort(
		(deps.send ?? sendToPinned)(target, post, signal),
		signal
	);
}

/** Whether `postWebhook` would send to this address as DNS answers now. */
export async function isWebhookUrlAllowed(
	url: string,
	deps: WebhookPostDeps = {}
): Promise<boolean> {
	try {
		await orAbort(
			(deps.resolve ?? resolvePinnedTarget)(url),
			AbortSignal.timeout(deps.timeoutMs ?? WEBHOOK_TIMEOUT_MS)
		);
		return true;
	} catch {
		return false;
	}
}
