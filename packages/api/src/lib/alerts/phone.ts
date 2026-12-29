import { createHash } from "node:crypto";
import type { PhonePushConfig } from "./config.ts";
import type { AlertMessage } from "./messages.ts";

/**
 * Phone alerts through Expo's push service: one HTTPS call and one kind of
 * token reach iPhone and Android, and the Apple and Firebase keys stay in the
 * Expo project instead of on this server.
 * https://docs.expo.dev/push-notifications/sending-notifications/
 */
const EXPO_PUSH_API = "https://exp.host/--/api/v2/push";

/** The Android channel the app makes (apps/native/lib/push.ts). */
export const PHONE_CHANNEL_ID = "alerts";

/** Expo takes at most this many receipt ids in one call. */
export const RECEIPTS_MAX = 1000;

const TTL_SECONDS = 24 * 60 * 60;
const TIMEOUT_MS = 10_000;
const TOKEN = /^Expo(?:nent)?PushToken\[[A-Za-z0-9_:-]{8,200}\]$/;
/** Apple refuses a collapse id of more than 64 bytes. */
const COLLAPSE_ID_MAX = 64;

export type PhonePlatform = "android" | "ios";

export interface PhoneDeviceInput {
	platform: PhonePlatform;
	token: string;
}

/** Reads { token } from DELETE /phone/devices. */
export function readPhoneToken(body: unknown): string | null {
	if (!body || typeof body !== "object") {
		return null;
	}
	const { token } = body as { token?: unknown };
	return typeof token === "string" && TOKEN.test(token) ? token : null;
}

/** Reads { token, platform } from POST /phone/devices. */
export function readPhoneDevice(body: unknown): PhoneDeviceInput | null {
	const token = readPhoneToken(body);
	if (!token) {
		return null;
	}
	const { platform } = body as { platform?: unknown };
	return platform === "android" || platform === "ios"
		? { platform, token }
		: null;
}

/** The alert's tag, or a hash of it when Apple would refuse its length. */
export function collapseIdOf(tag: string): string {
	return Buffer.byteLength(tag) <= COLLAPSE_ID_MAX
		? tag
		: createHash("sha256").update(tag).digest("hex");
}

/**
 * One alert as Expo takes it. `tag` (Android) and `collapseId` (iPhone) make
 * a second notice about the same event replace the first one.
 */
export function phoneMessage(token: string, message: AlertMessage) {
	const id = collapseIdOf(message.tag);
	return {
		body: message.body,
		channelId: PHONE_CHANNEL_ID,
		collapseId: id,
		data: { url: message.path },
		sound: "default",
		tag: id,
		title: message.title,
		to: token,
		ttl: TTL_SECONDS,
	};
}

/** "gone" means the token is dead and its row should be deleted. */
export type PhoneSendStatus = "failed" | "gone" | "ok";

export interface PhoneSendResult {
	status: PhoneSendStatus;
	/** Asks for the receipt later; null without one. */
	ticketId: string | null;
	token: string;
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

async function callExpo(
	path: "getReceipts" | "send",
	body: unknown,
	config: PhonePushConfig,
	fetcher: Fetch
): Promise<unknown> {
	try {
		const response = await fetcher(`${EXPO_PUSH_API}/${path}`, {
			body: JSON.stringify(body),
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json",
				...(config.accessToken
					? { Authorization: `Bearer ${config.accessToken}` }
					: {}),
			},
			method: "POST",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) {
			console.error(`[alerts] phone push ${path} answered ${response.status}`);
			return null;
		}
		const answer = (await response.json()) as { data?: unknown } | null;
		return answer?.data ?? null;
	} catch (error) {
		const name = error instanceof Error ? error.name : "error";
		console.error(`[alerts] phone push ${path} failed: ${name}`);
		return null;
	}
}

/** Reads a ticket or a receipt; both have the same shape. */
function statusOf(value: unknown): PhoneSendStatus {
	if (!value || typeof value !== "object") {
		return "failed";
	}
	const { details, status } = value as { details?: unknown; status?: unknown };
	if (status === "ok") {
		return "ok";
	}
	const code =
		details && typeof details === "object"
			? (details as { error?: unknown }).error
			: null;
	if (code === "DeviceNotRegistered") {
		return "gone";
	}
	// The code only: Expo's message repeats the token.
	console.error(
		`[alerts] phone push refused: ${typeof code === "string" ? code : "no reason"}`
	);
	return "failed";
}

/** Sends one alert to a member's phones, in one call. Never throws. */
export async function sendPhonePush(
	tokens: readonly string[],
	message: AlertMessage,
	config: PhonePushConfig,
	fetcher: Fetch = fetch
): Promise<PhoneSendResult[]> {
	if (tokens.length === 0) {
		return [];
	}
	const messages = tokens.map((token) => phoneMessage(token, message));
	const data = await callExpo("send", messages, config, fetcher);
	if (!Array.isArray(data)) {
		return tokens.map((token) => ({ status: "failed", ticketId: null, token }));
	}
	// Tickets come back in the order of the messages.
	return tokens.map((token, index) => {
		const ticket: unknown = data[index];
		const id = (ticket as { id?: unknown } | null | undefined)?.id;
		return {
			status: statusOf(ticket),
			ticketId: typeof id === "string" ? id : null,
			token,
		};
	});
}

/**
 * What became of earlier sends, by ticket id. A ticket Expo says nothing
 * about yet is left out; null when the call failed.
 */
export async function readPhoneReceipts(
	ids: readonly string[],
	config: PhonePushConfig,
	fetcher: Fetch = fetch
): Promise<Map<string, PhoneSendStatus> | null> {
	const data = await callExpo("getReceipts", { ids }, config, fetcher);
	if (!data || typeof data !== "object") {
		return null;
	}
	const receipts = new Map<string, PhoneSendStatus>();
	const byId = new Map<string, unknown>(Object.entries(data));
	for (const id of ids) {
		if (byId.has(id)) {
			receipts.set(id, statusOf(byId.get(id)));
		}
	}
	return receipts;
}
