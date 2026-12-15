import type { AlertMessage } from "./messages.ts";

/**
 * Browser alerts through Web Push. The browser gives us an endpoint on its
 * push service and two keys; we post an encrypted payload there and the
 * service worker (apps/web/public/sw-push.js) shows it.
 */

export interface PushSubscriptionInput {
	auth: string;
	endpoint: string;
	p256dh: string;
}

/**
 * The push services of the browsers we support. The server posts to the
 * endpoint a browser hands us, so only these hosts are taken: any other
 * address would let a member make the server call it.
 */
const PUSH_HOST_SUFFIXES = [
	"fcm.googleapis.com",
	"android.googleapis.com",
	"push.services.mozilla.com",
	"push.apple.com",
	"notify.windows.com",
] as const;

const ENDPOINT_MAX = 1024;
const KEY = /^[A-Za-z0-9_-]+={0,2}$/;
const P256DH_LENGTH = { max: 100, min: 80 };
const AUTH_LENGTH = { max: 32, min: 16 };

function pushHostAllowed(host: string): boolean {
	return PUSH_HOST_SUFFIXES.some(
		(suffix) => host === suffix || host.endsWith(`.${suffix}`)
	);
}

function keyOk(
	value: unknown,
	length: { max: number; min: number }
): value is string {
	return (
		typeof value === "string" &&
		value.length >= length.min &&
		value.length <= length.max &&
		KEY.test(value)
	);
}

/** Reads PushSubscription.toJSON() as the browser sends it. */
export function readPushSubscription(
	body: unknown
): PushSubscriptionInput | null {
	if (!body || typeof body !== "object") {
		return null;
	}
	const { endpoint, keys } = body as { endpoint?: unknown; keys?: unknown };
	if (typeof endpoint !== "string" || endpoint.length > ENDPOINT_MAX) {
		return null;
	}
	let url: URL;
	try {
		url = new URL(endpoint);
	} catch {
		return null;
	}
	if (
		url.protocol !== "https:" ||
		url.username ||
		url.password ||
		url.port ||
		!pushHostAllowed(url.hostname)
	) {
		return null;
	}
	if (!keys || typeof keys !== "object") {
		return null;
	}
	const { auth, p256dh } = keys as { auth?: unknown; p256dh?: unknown };
	if (!(keyOk(p256dh, P256DH_LENGTH) && keyOk(auth, AUTH_LENGTH))) {
		return null;
	}
	return { auth, endpoint: url.href, p256dh };
}

/** Reads { endpoint } from DELETE /push/subscriptions. */
export function readEndpoint(body: unknown): string | null {
	if (!body || typeof body !== "object") {
		return null;
	}
	const { endpoint } = body as { endpoint?: unknown };
	if (typeof endpoint !== "string" || endpoint.length > ENDPOINT_MAX) {
		return null;
	}
	try {
		return new URL(endpoint).href;
	} catch {
		return null;
	}
}

/** What the service worker reads; `url` is a path on the site. */
export interface PushPayload {
	body: string;
	tag: string;
	title: string;
	url: string;
}

export function pushPayload(message: AlertMessage): PushPayload {
	return {
		body: message.body,
		tag: message.tag,
		title: message.title,
		url: message.path,
	};
}

export type PushSendResult = "ok" | "gone" | "failed";

export interface PushKeys {
	privateKey: string;
	publicKey: string;
	subject: string;
}

/** Sends one payload. "gone" means the browser dropped the subscription. */
export type PushSender = (
	subscription: PushSubscriptionInput,
	payload: PushPayload,
	keys: PushKeys
) => Promise<PushSendResult>;

const PUSH_TTL_SECONDS = 24 * 60 * 60;
const PUSH_TIMEOUT_MS = 10_000;

export const sendWebPush: PushSender = async (subscription, payload, keys) => {
	const webpush = await import("web-push");
	try {
		await webpush.sendNotification(
			{
				endpoint: subscription.endpoint,
				keys: { auth: subscription.auth, p256dh: subscription.p256dh },
			},
			JSON.stringify(payload),
			{
				TTL: PUSH_TTL_SECONDS,
				timeout: PUSH_TIMEOUT_MS,
				urgency: "normal",
				vapidDetails: {
					privateKey: keys.privateKey,
					publicKey: keys.publicKey,
					subject: keys.subject,
				},
			}
		);
		return "ok";
	} catch (error) {
		const status =
			error && typeof error === "object" && "statusCode" in error
				? Number((error as { statusCode: unknown }).statusCode)
				: 0;
		if (status === 404 || status === 410) {
			return "gone";
		}
		console.error(`[alerts] web push failed${status ? `: ${status}` : ""}`);
		return "failed";
	}
};
