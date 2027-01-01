import {
	ALERT_TYPES,
	type AlertType,
	type AlertTypeChoice,
	isAlertType,
	type MyAlerts,
	type MyEmailAlerts,
	type MyPushAlerts,
	type MyTelegramAlerts,
	type TelegramLinkStart,
} from "@updatenight/types/alerts";
import { apiBase } from "./api-base";
import { isRecord } from "./is-record";
import { isOfflineSwitchedOff, serviceWorkerUrl } from "./offline/config";

/**
 * The browser client of /api/alerts: Telegram linking, browser push, alert
 * mails and the kinds of alert each one gets. Calls answer null instead of
 * throwing, and the section shows a short retry message then.
 */

const REQUEST_TIMEOUT_MS = 15_000;
const SIGN_OUT_TIMEOUT_MS = 3000;

function readChoice(value: unknown): AlertTypeChoice | null {
	if (!isRecord(value)) {
		return null;
	}
	const choice = {} as AlertTypeChoice;
	for (const type of ALERT_TYPES) {
		// An API from before this kind sends nothing for it: on, its default.
		const on = value[type] ?? true;
		if (typeof on !== "boolean") {
			return null;
		}
		choice[type] = on;
	}
	return choice;
}

function readTelegram(value: unknown): MyTelegramAlerts | null | undefined {
	if (value === null) {
		return null;
	}
	if (!isRecord(value)) {
		return;
	}
	const types = readChoice(value.types);
	const { bot, linked, linkedName } = value;
	if (
		!types ||
		typeof bot !== "string" ||
		typeof linked !== "boolean" ||
		!(linkedName === null || typeof linkedName === "string")
	) {
		return;
	}
	return { bot, linked, linkedName, types };
}

function readPush(value: unknown): MyPushAlerts | null | undefined {
	if (value === null) {
		return null;
	}
	if (!isRecord(value)) {
		return;
	}
	const types = readChoice(value.types);
	const { devices, publicKey } = value;
	if (
		!types ||
		typeof publicKey !== "string" ||
		typeof devices !== "number" ||
		!Number.isInteger(devices) ||
		devices < 0
	) {
		return;
	}
	return { devices, publicKey, types };
}

function readEmail(value: unknown): MyEmailAlerts | null | undefined {
	// Missing in the answer of an API from before the alert mails.
	if (value === null || value === undefined) {
		return null;
	}
	if (!(isRecord(value) && isRecord(value.types))) {
		return;
	}
	const { follow, job, reply } = value.types;
	if (
		typeof follow !== "boolean" ||
		typeof reply !== "boolean" ||
		typeof value.verified !== "boolean"
	) {
		return;
	}
	// Job mails are in the answer only while the server sends them.
	return {
		types: { follow, reply, ...(typeof job === "boolean" ? { job } : {}) },
		verified: value.verified,
	};
}

/** Reads GET /api/alerts/me; null when the answer is not in its shape. */
export function readMyAlerts(value: unknown): MyAlerts | null {
	if (!(isRecord(value) && Array.isArray(value.types))) {
		return null;
	}
	const telegram = readTelegram(value.telegram);
	const push = readPush(value.push);
	const email = readEmail(value.email);
	if (telegram === undefined || push === undefined || email === undefined) {
		return null;
	}
	if (!(telegram || push || email)) {
		return null;
	}
	const types = value.types.filter(isAlertType);
	return { email, push, telegram, types };
}

async function call(
	path: string,
	method: string,
	body?: unknown,
	timeoutMs = REQUEST_TIMEOUT_MS
): Promise<unknown> {
	try {
		const response = await fetch(`${apiBase()}/api/alerts${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			cache: "no-store",
			credentials: "include",
			headers:
				body === undefined ? undefined : { "Content-Type": "application/json" },
			method,
			signal: AbortSignal.timeout(timeoutMs),
		});
		if (!response.ok) {
			return null;
		}
		return await response.json();
	} catch {
		return null;
	}
}

export async function getMyAlerts(): Promise<MyAlerts | null> {
	return readMyAlerts(await call("/me", "GET"));
}

/**
 * GET /api/alerts/me, telling "off" apart from a failed read. The API answers
 * 404 while the server has every channel off: then the account page leaves
 * the Alerts section out instead of offering a retry that cannot work.
 */
export async function loadMyAlerts(): Promise<MyAlerts | "off" | null> {
	try {
		const response = await fetch(`${apiBase()}/api/alerts/me`, {
			cache: "no-store",
			credentials: "include",
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (response.status === 404) {
			return "off";
		}
		if (!response.ok) {
			return null;
		}
		return readMyAlerts(await response.json());
	} catch {
		return null;
	}
}

export async function startTelegramLink(): Promise<TelegramLinkStart | null> {
	const answer = await call("/telegram/link", "POST", {});
	if (
		isRecord(answer) &&
		typeof answer.url === "string" &&
		answer.url.startsWith("https://t.me/") &&
		typeof answer.expiresAt === "string"
	) {
		return { expiresAt: answer.expiresAt, url: answer.url };
	}
	return null;
}

export async function unlinkTelegram(): Promise<MyAlerts | null> {
	return readMyAlerts(await call("/telegram", "DELETE"));
}

export async function saveAlertTypes(
	channel: "email" | "push" | "telegram",
	types: Partial<Record<AlertType, boolean>>
): Promise<MyAlerts | null> {
	return readMyAlerts(await call(`/${channel}/types`, "PUT", { types }));
}

/**
 * True when this browser can get push alerts at all. Alerts live in the
 * offline worker (public/sw.js), so with its kill switch NEXT_PUBLIC_OFFLINE
 * at "0", which removes every worker on each page load, there are none.
 */
export function pushSupported(): boolean {
	return (
		!isOfflineSwitchedOff(process.env.NEXT_PUBLIC_OFFLINE) &&
		typeof window !== "undefined" &&
		"serviceWorker" in navigator &&
		"PushManager" in window &&
		"Notification" in window
	);
}

const IPHONE = /iPhone|iPad|iPod/;

/**
 * True for a page open in a browser tab on an iPhone or iPad. Web Push works
 * there only in the site opened from the home screen, so the settings show
 * that step first. An iPad calls itself a Mac; its touch points tell them apart.
 */
export function needsHomeScreen(device: {
	maxTouchPoints: number;
	standalone: boolean;
	userAgent: string;
}): boolean {
	const apple =
		IPHONE.test(device.userAgent) ||
		(device.userAgent.includes("Macintosh") && device.maxTouchPoints > 1);
	return apple && !device.standalone;
}

/**
 * needsHomeScreen for the browser this runs in. False with the offline worker
 * switched off: then alerts work nowhere and the step would be for nothing.
 */
export function thisBrowserNeedsHomeScreen(): boolean {
	return (
		!isOfflineSwitchedOff(process.env.NEXT_PUBLIC_OFFLINE) &&
		needsHomeScreen({
			maxTouchPoints: navigator.maxTouchPoints,
			standalone: window.matchMedia("(display-mode: standalone)").matches,
			userAgent: navigator.userAgent,
		})
	);
}

/** The VAPID key as PushManager.subscribe takes it. */
export function applicationServerKey(
	base64url: string
): Uint8Array<ArrayBuffer> {
	const base64 = base64url.replaceAll("-", "+").replaceAll("_", "/");
	const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
	const raw = atob(padded);
	const bytes = new Uint8Array(new ArrayBuffer(raw.length));
	for (let index = 0; index < raw.length; index += 1) {
		bytes[index] = raw.charCodeAt(index);
	}
	return bytes;
}

async function workerRegistration(): Promise<ServiceWorkerRegistration> {
	const existing = await navigator.serviceWorker.getRegistration("/");
	// One that is still installing cannot subscribe yet: wait for it below.
	if (existing?.active) {
		return existing;
	}
	await navigator.serviceWorker.register(
		serviceWorkerUrl(process.env.NEXT_PUBLIC_SERVER_URL),
		{ scope: "/", updateViaCache: "none" }
	);
	return await navigator.serviceWorker.ready;
}

/** This browser's subscription, if it has one. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
	if (!pushSupported()) {
		return null;
	}
	try {
		const registration = await navigator.serviceWorker.getRegistration("/");
		return (await registration?.pushManager.getSubscription()) ?? null;
	} catch {
		return null;
	}
}

/**
 * False when the server says that it does not know this browser: another
 * member turned alerts on here, or the member has too many browsers. Without
 * an answer it stays true, and shownPushStatus still looks at the count.
 */
export async function serverKnowsBrowser(endpoint: string): Promise<boolean> {
	const answer = await call("/push/subscriptions/check", "POST", { endpoint });
	return !(isRecord(answer) && answer.known === false);
}

/**
 * "on" only while the server knows a browser of this member: a subscription
 * it does not know gets no alerts, and has to be turned on again.
 */
export function shownPushStatus<Status extends string>(
	status: Status,
	devices: number
): Status | "off" {
	return status === "on" && devices === 0 ? "off" : status;
}

export type PushTurnOn =
	| { alerts: MyAlerts; ok: true }
	| { ok: false; reason: "denied" | "failed" };

/**
 * Asks for permission, then subscribes this browser and tells the server.
 * Call it only from a click: browsers refuse a prompt that was not asked for.
 */
export async function turnOnPush(publicKey: string): Promise<PushTurnOn> {
	try {
		const permission = await Notification.requestPermission();
		if (permission !== "granted") {
			return { ok: false, reason: "denied" };
		}
		const registration = await workerRegistration();
		const subscription =
			(await registration.pushManager.getSubscription()) ??
			(await registration.pushManager.subscribe({
				applicationServerKey: applicationServerKey(publicKey),
				userVisibleOnly: true,
			}));
		const alerts = readMyAlerts(
			await call("/push/subscriptions", "POST", subscription.toJSON())
		);
		if (alerts) {
			return { alerts, ok: true };
		}
		// The server does not know this browser, so it must not look turned on.
		await subscription.unsubscribe().catch(() => false);
		return { ok: false, reason: "failed" };
	} catch {
		return { ok: false, reason: "failed" };
	}
}

export interface PushTurnOff {
	/** The settings now; null when the server did not answer. */
	alerts: MyAlerts | null;
	/** This browser gets no alerts any more. */
	off: boolean;
}

/**
 * Unsubscribes this browser and forgets it on the server. One of both is
 * enough to end the alerts: the server drops a dead subscription by itself.
 */
export async function turnOffPush(): Promise<PushTurnOff> {
	const subscription = await currentPushSubscription();
	if (!subscription) {
		return { alerts: await getMyAlerts(), off: true };
	}
	const { endpoint } = subscription;
	const unsubscribed = await subscription.unsubscribe().then(
		() => true,
		() => false
	);
	const alerts = readMyAlerts(
		await call("/push/subscriptions", "DELETE", { endpoint })
	);
	return { alerts, off: unsubscribed || alerts !== null };
}

/**
 * Signs out, and this browser stops getting the member's alerts. `signOut`
 * answers whether the member is signed out; when not, the alerts stay on. The
 * server forgets the browser first, because only a signed-in member can ask
 * for that. Its calls are short and quiet, so sign-out never waits for long.
 */
export async function signOutWithAlerts(
	signOut: () => Promise<boolean>
): Promise<boolean> {
	const subscription = await currentPushSubscription();
	if (!subscription) {
		return await signOut();
	}
	const tellServer = (method: "DELETE" | "POST", body: unknown) =>
		call("/push/subscriptions", method, body, SIGN_OUT_TIMEOUT_MS);
	await tellServer("DELETE", { endpoint: subscription.endpoint });
	let signedOut = false;
	try {
		signedOut = await signOut();
	} finally {
		if (signedOut) {
			await subscription.unsubscribe().catch(() => false);
		} else {
			await tellServer("POST", subscription.toJSON());
		}
	}
	return signedOut;
}
