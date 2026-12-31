import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { type AlertMessage, alertUrl } from "./messages.ts";

/**
 * Telegram alerts. A member links a chat by opening the bot with a one-time
 * start code (https://t.me/<bot>?start=<code>); Telegram then posts the
 * "/start <code>" message to our webhook, which ties the chat to the member.
 * Only the hash of the code is stored, and it expires after a few minutes.
 */

/** How long a start code works. */
export const LINK_CODE_TTL_MS = 15 * 60 * 1000;

const TELEGRAM_API = "https://api.telegram.org";
const SEND_TIMEOUT_MS = 10_000;
/** How often one message is sent again after "too many requests". */
const FLOOD_RETRIES = 3;
/** The longest wait Telegram may ask for before the message is given up. */
const FLOOD_WAIT_MAX_S = 60;
// Telegram start parameters: up to 64 of A-Z, a-z, 0-9, _ and -.
const START_CODE = /^[A-Za-z0-9_-]{16,64}$/;
const START_COMMAND = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/;
const STOP_COMMAND = /^\/stop(?:@\w+)?\s*$/;
const NAME_MAX = 64;

export interface LinkCode {
	code: string;
	expiresAt: Date;
	hash: string;
}

export function hashLinkCode(code: string): string {
	return createHash("sha256").update(code).digest("hex");
}

export function newLinkCode(now: Date = new Date()): LinkCode {
	const code = randomBytes(18).toString("base64url");
	return {
		code,
		expiresAt: new Date(now.getTime() + LINK_CODE_TTL_MS),
		hash: hashLinkCode(code),
	};
}

export function telegramStartLink(bot: string, code: string): string {
	return `https://t.me/${encodeURIComponent(bot)}?start=${encodeURIComponent(code)}`;
}

/** True when the webhook call carries our secret. */
export function webhookSecretMatches(
	header: string | undefined,
	secret: string
): boolean {
	if (!header) {
		return false;
	}
	const given = Buffer.from(header);
	const wanted = Buffer.from(secret);
	return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** What the webhook acts on; everything else is ignored. */
export type TelegramCommand =
	| { chatId: string; code: string | null; kind: "start"; name: string }
	| { chatId: string; kind: "stop" };

interface TelegramChat {
	first_name?: unknown;
	id?: unknown;
	last_name?: unknown;
	type?: unknown;
	username?: unknown;
}

function textOf(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

function chatName(chat: TelegramChat): string {
	const username = textOf(chat.username);
	const full = [textOf(chat.first_name), textOf(chat.last_name)]
		.filter(Boolean)
		.join(" ");
	const name = username ? `@${username}` : full;
	return (name || "Telegram").slice(0, NAME_MAX);
}

/**
 * Reads one Telegram update. Only text messages in a private chat count:
 * the bot never acts on a group.
 */
export function readTelegramUpdate(update: unknown): TelegramCommand | null {
	if (!update || typeof update !== "object") {
		return null;
	}
	const message = (update as { message?: unknown }).message;
	if (!message || typeof message !== "object") {
		return null;
	}
	const { chat, text } = message as { chat?: TelegramChat; text?: unknown };
	if (!chat || chat.type !== "private") {
		return null;
	}
	const id = chat.id;
	if (!(typeof id === "number" && Number.isSafeInteger(id))) {
		return null;
	}
	const chatId = String(id);
	const body = textOf(text);
	if (STOP_COMMAND.test(body)) {
		return { chatId, kind: "stop" };
	}
	const start = START_COMMAND.exec(body);
	if (!start) {
		return null;
	}
	const raw = start[1] ?? "";
	const code = START_CODE.test(raw) ? raw : null;
	return { chatId, code, kind: "start", name: chatName(chat) };
}

const HTML_ESCAPES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
};
const HTML_SPECIAL = /[&<>"]/g;

export function escapeHtml(text: string): string {
	return text.replace(HTML_SPECIAL, (char) => HTML_ESCAPES[char] ?? char);
}

/** The text of one alert in Telegram's HTML mode. */
export function telegramAlertText(
	message: AlertMessage,
	siteUrl: string
): string {
	const lines = [`<b>${escapeHtml(message.title)}</b>`];
	if (message.body) {
		lines.push(escapeHtml(message.body));
	}
	const url = alertUrl(message, siteUrl);
	lines.push(`<a href="${escapeHtml(url)}">Open on Update Night</a>`);
	return lines.join("\n");
}

export type TelegramSendResult = "ok" | "blocked" | "failed";

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

async function callTelegram(
	token: string,
	method: string,
	body: Record<string, unknown>,
	fetcher: Fetch
): Promise<Response> {
	return await fetcher(`${TELEGRAM_API}/bot${token}/${method}`, {
		body: JSON.stringify(body),
		headers: { "Content-Type": "application/json" },
		method: "POST",
		signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
	});
}

const pause = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/** The seconds a 429 answer asks to wait, or null when it does not say. */
async function floodWait(response: Response): Promise<number | null> {
	const answer = (await response.json().catch(() => null)) as {
		parameters?: { retry_after?: unknown };
	} | null;
	const seconds = answer?.parameters?.retry_after;
	return typeof seconds === "number" && seconds >= 0 ? seconds : null;
}

/**
 * Calls sendMessage, and again after the wait Telegram asks for: it takes
 * about 30 messages a second, and one post or digest can alert many chats.
 * Without a `wait` the first answer counts.
 */
async function sendWithWaits(
	token: string,
	body: Record<string, unknown>,
	fetcher: Fetch,
	wait: ((ms: number) => Promise<void>) | null
): Promise<Response> {
	for (let retry = 0; ; retry += 1) {
		const response = await callTelegram(token, "sendMessage", body, fetcher);
		if (!wait || response.status !== 429 || retry === FLOOD_RETRIES) {
			return response;
		}
		const seconds = await floodWait(response);
		if (seconds === null || seconds > FLOOD_WAIT_MAX_S) {
			return response;
		}
		await wait(seconds * 1000);
	}
}

/**
 * Sends one message. "blocked" means the member blocked the bot or the chat
 * is gone (Telegram answers 403 or 400 "chat not found"), so the link should
 * be dropped. The token never shows in a log line.
 */
export async function sendTelegramMessage(
	input: { chatId: string; html: string; token: string },
	fetcher: Fetch = fetch,
	wait: ((ms: number) => Promise<void>) | null = pause
): Promise<TelegramSendResult> {
	try {
		const response = await sendWithWaits(
			input.token,
			{
				chat_id: input.chatId,
				link_preview_options: { is_disabled: true },
				parse_mode: "HTML",
				text: input.html,
			},
			fetcher,
			wait
		);
		if (response.ok) {
			return "ok";
		}
		if (response.status === 403) {
			return "blocked";
		}
		if (response.status === 400) {
			const answer = (await response.json().catch(() => null)) as {
				description?: unknown;
			} | null;
			const description = textOf(answer?.description).toLowerCase();
			if (description.includes("chat not found")) {
				return "blocked";
			}
		}
		console.error(`[alerts] telegram send answered ${response.status}`);
		return "failed";
	} catch (error) {
		const name = error instanceof Error ? error.name : "error";
		console.error(`[alerts] telegram send failed: ${name}`);
		return "failed";
	}
}

/**
 * Answers a person who wrote to the bot. It is asked once: a reply that
 * comes minutes later no longer helps, and the person can write again.
 */
export async function replyTelegramMessage(
	input: { chatId: string; html: string; token: string },
	fetcher: Fetch = fetch
): Promise<TelegramSendResult> {
	return await sendTelegramMessage(input, fetcher, null);
}

/** Points the bot's webhook at this server. */
export async function setTelegramWebhook(
	input: { secret: string; token: string; url: string },
	fetcher: Fetch = fetch
): Promise<boolean> {
	try {
		const response = await callTelegram(
			input.token,
			"setWebhook",
			{
				allowed_updates: ["message"],
				secret_token: input.secret,
				url: input.url,
			},
			fetcher
		);
		if (!response.ok) {
			console.error(`[alerts] telegram setWebhook answered ${response.status}`);
		}
		return response.ok;
	} catch (error) {
		const name = error instanceof Error ? error.name : "error";
		console.error(`[alerts] telegram setWebhook failed: ${name}`);
		return false;
	}
}
