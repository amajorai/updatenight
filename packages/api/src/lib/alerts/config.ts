import { newsletterPublicEnabled } from "@updatenight/config/newsletter";
import { ALERT_TYPES, type AlertType } from "@updatenight/types/alerts";

/**
 * The two alert channels and their switches. Each is off unless its switch
 * is exactly "true" and every key it needs is set, so a server without them
 * behaves as before: no route answers, nothing is sent and the settings
 * section is not shown. Only booleans and the public parts (the bot name, the
 * VAPID public key) ever leave the server.
 */
export const TELEGRAM_ALERTS_ENV = "TELEGRAM_ALERTS_ENABLED";
export const WEB_PUSH_ENV = "WEB_PUSH_ENABLED";
export const TELEGRAM_SET_WEBHOOK_ENV = "TELEGRAM_SET_WEBHOOK";
const SET_WEBHOOK_ON = new Set(["1", "true"]);

type EnvSource = Record<string, string | undefined>;

export interface TelegramAlertsConfig {
	/** The bot's username, without the @. */
	bot: string;
	/** The public address of the API, for the webhook. */
	publicApiUrl: string | null;
	/**
	 * True only with TELEGRAM_SET_WEBHOOK=1: the server then points the bot's
	 * webhook at itself on start. Off by default, because the bot's webhook
	 * may belong to the Telegram relay worker (TG_RELAY_URL), and moving it
	 * would cut the relay's channel feed.
	 */
	setWebhook: boolean;
	/** Web addresses in the messages start here. */
	siteUrl: string;
	token: string;
	/** Telegram sends it back in X-Telegram-Bot-Api-Secret-Token. */
	webhookSecret: string;
}

export interface WebPushConfig {
	privateKey: string;
	publicKey: string;
	siteUrl: string;
	/** A mailto: or https: address the push services can reach us at. */
	subject: string;
}

const BOT_NAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;
// Telegram allows 1 to 256 characters of A-Z, a-z, 0-9, _ and -.
const WEBHOOK_SECRET = /^[A-Za-z0-9_-]{16,256}$/;
const LEADING_AT = /^@/;
const TRAILING_SLASHES = /\/+$/;

function value(source: EnvSource, name: string): string {
	return source[name]?.trim() ?? "";
}

function siteUrlOf(source: EnvSource): string {
	const site = value(source, "SITE_URL") || "https://updatenight.com";
	return site.replace(TRAILING_SLASHES, "");
}

function urlOrNull(raw: string): string | null {
	try {
		return new URL(raw).origin;
	} catch {
		return null;
	}
}

export function telegramAlertsConfig(
	source: EnvSource = process.env
): TelegramAlertsConfig | null {
	if (value(source, TELEGRAM_ALERTS_ENV) !== "true") {
		return null;
	}
	const token = value(source, "TELEGRAM_BOT_TOKEN");
	const bot = value(source, "TELEGRAM_BOT_USERNAME").replace(LEADING_AT, "");
	const webhookSecret = value(source, "TELEGRAM_WEBHOOK_SECRET");
	if (!(token && BOT_NAME.test(bot) && WEBHOOK_SECRET.test(webhookSecret))) {
		return null;
	}
	return {
		bot,
		publicApiUrl: urlOrNull(value(source, "BETTER_AUTH_URL")),
		setWebhook: SET_WEBHOOK_ON.has(value(source, TELEGRAM_SET_WEBHOOK_ENV)),
		siteUrl: siteUrlOf(source),
		token,
		webhookSecret,
	};
}

export function webPushConfig(
	source: EnvSource = process.env
): WebPushConfig | null {
	if (value(source, WEB_PUSH_ENV) !== "true") {
		return null;
	}
	const publicKey = value(source, "VAPID_PUBLIC_KEY");
	const privateKey = value(source, "VAPID_PRIVATE_KEY");
	const subject = value(source, "VAPID_SUBJECT");
	const subjectOk =
		subject.startsWith("mailto:") || subject.startsWith("https://");
	if (!(publicKey && privateKey && subjectOk)) {
		return null;
	}
	return { privateKey, publicKey, siteUrl: siteUrlOf(source), subject };
}

/** True when at least one channel is on. */
export function alertsOn(source: EnvSource = process.env): boolean {
	return (
		telegramAlertsConfig(source) !== null || webPushConfig(source) !== null
	);
}

/**
 * The kinds this server sends. The digest alert links to a public issue
 * page, so it exists only while the newsletter is public.
 */
export function availableAlertTypes(
	source: EnvSource = process.env
): AlertType[] {
	return ALERT_TYPES.filter(
		(type) => type !== "digest" || newsletterPublicEnabled(source)
	);
}
