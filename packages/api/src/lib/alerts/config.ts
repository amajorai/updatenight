import { newsletterPublicEnabled } from "@updatenight/config/newsletter";
import {
	type NewsletterTokenKeys,
	readNewsletterTokenKeys,
} from "@updatenight/db/newsletter-tokens";
import { serverSiteUrl } from "@updatenight/env/site";
import { ALERT_TYPES, type AlertType } from "@updatenight/types/alerts";

/**
 * The alert channels and their switches. Telegram, push and the mails are
 * each off unless the switch is exactly "true" and every key it needs is set.
 * With none of them no route answers, nothing is sent and the settings
 * section is not shown. Only booleans and the public parts (the bot name, the
 * VAPID public key) ever leave the server.
 */
export const TELEGRAM_ALERTS_ENV = "TELEGRAM_ALERTS_ENABLED";
export const WEB_PUSH_ENV = "WEB_PUSH_ENABLED";
export const EMAIL_ALERTS_ENV = "EMAIL_ALERTS_ENABLED";
export const JOB_ALERT_EMAILS_ENV = "JOB_ALERT_EMAILS_ENABLED";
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

export interface EmailAlertsConfig {
	/** Signs the unsubscribe link of each mail. */
	keys: NewsletterTokenKeys;
	/** The public address of the API, for the one-click unsubscribe. */
	publicApiUrl: string;
	/** The unsubscribe page lives here. */
	siteUrl: string;
}

/**
 * The follow and reply mails. On only with EMAIL_ALERTS_ENABLED=true, a mail
 * key (USESEND_API_KEY) and a secret that signs the unsubscribe link
 * (NEWSLETTER_TOKEN_SECRET), because no such mail goes out without a working
 * way out of it.
 */
export function emailAlertsConfig(
	source: EnvSource = process.env
): EmailAlertsConfig | null {
	if (value(source, EMAIL_ALERTS_ENV) !== "true") {
		return null;
	}
	const keys = readNewsletterTokenKeys(source);
	const publicApiUrl = urlOrNull(value(source, "BETTER_AUTH_URL"));
	if (!(value(source, "USESEND_API_KEY") && keys && publicApiUrl)) {
		return null;
	}
	return { keys, publicApiUrl, siteUrl: serverSiteUrl(source) };
}

/**
 * True when new jobs that fit are mailed too. A second switch on top of the
 * alert mails, off by default: without it a new job goes to Telegram and push only.
 */
export function jobMailsOn(source: EnvSource = process.env): boolean {
	return (
		value(source, JOB_ALERT_EMAILS_ENV) === "true" &&
		emailAlertsConfig(source) !== null
	);
}

/** True when Telegram or push is on; the mails are asked about apart. */
export function alertsOn(source: EnvSource = process.env): boolean {
	return (
		telegramAlertsConfig(source) !== null ||
		webPushConfig(source) !== null ||
		phonePushConfig(source) !== null
	);
}

export const PHONE_PUSH_ENV = "PHONE_PUSH_ENABLED";

export interface PhonePushConfig {
	/** Only for an Expo project that asks for one; null without. */
	accessToken: string | null;
}

/**
 * Alerts in the phone app. The switch is enough on this side: the Apple and
 * Firebase keys live in the Expo project of the app.
 */
export function phonePushConfig(
	source: EnvSource = process.env
): PhonePushConfig | null {
	if (value(source, PHONE_PUSH_ENV) !== "true") {
		return null;
	}
	return { accessToken: value(source, "EXPO_ACCESS_TOKEN") || null };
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
