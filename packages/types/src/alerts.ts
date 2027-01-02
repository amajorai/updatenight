/**
 * Alerts: short messages about the member's own activity, sent to a linked
 * Telegram chat, shown by the browser through Web Push, or mailed. A channel
 * is off until the server has its keys (packages/api/src/lib/alerts/config.ts),
 * and the settings section is left out while all are off.
 */

/** Every kind of alert, in the order the settings list them. */
export const ALERT_TYPES = [
	"reply",
	"reaction",
	"follow",
	"following",
	"job",
	"topic",
	"request",
	"digest",
] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

/** The label of each alert kind in the settings. */
export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
	reply: "Replies to your posts",
	reaction: "Reactions to your posts",
	follow: "New followers",
	following: "New posts from people you follow",
	job: "New jobs that fit you, while you are open to work",
	topic: "Daily summaries of topics you follow",
	request: "Answers to your tool requests",
	digest: "A new digest is out",
};

/** One channel's choice: which alert kinds it gets. */
export type AlertTypeChoice = Record<AlertType, boolean>;

/** The kinds that are also mailed; the others stay in Telegram and push. */
export const EMAIL_ALERT_TYPES = [
	"reply",
	"follow",
	"job",
] as const satisfies readonly AlertType[];

export type EmailAlertType = (typeof EMAIL_ALERT_TYPES)[number];

/** Which alert mails a member gets. */
export interface EmailAlertChoice {
	follow: boolean;
	/** Left out while the server mails no job alerts, which is the default. */
	job?: boolean;
	reply: boolean;
}

/** The email part of GET /api/alerts/me; null while the server mails none. */
export interface MyEmailAlerts {
	types: EmailAlertChoice;
	/** Alert mails go only to an address the member has confirmed. */
	verified: boolean;
}

/** What the unsubscribe link of an alert mail is about, and where it stands. */
export interface AlertEmailLink {
	type: EmailAlertType;
	/** True once these mails are off. */
	unsubscribed: boolean;
}

/** The Telegram part of GET /api/alerts/me; null while Telegram is off. */
export interface MyTelegramAlerts {
	/** The bot's username, without the @. */
	bot: string;
	linked: boolean;
	/** The linked chat's name; null while no chat is linked. */
	linkedName: string | null;
	types: AlertTypeChoice;
}

/** The browser part of GET /api/alerts/me; null while Web Push is off. */
export interface MyPushAlerts {
	/** How many browsers of this account get alerts. */
	devices: number;
	/** The VAPID public key, base64url, for PushManager.subscribe. */
	publicKey: string;
	types: AlertTypeChoice;
}

/** What GET /api/alerts/me answers. */
export interface MyAlerts {
	email: MyEmailAlerts | null;
	push: MyPushAlerts | null;
	telegram: MyTelegramAlerts | null;
	/** The kinds Telegram and push send now; the settings show only these. */
	types: AlertType[];
}

/** What GET /api/alerts/phone/me answers; a 404 while phone alerts are off. */
export interface MyPhoneAlerts {
	/** How many phones of this account get alerts. */
	devices: number;
	/** The kinds the server sends now; the app shows only these. */
	kinds: AlertType[];
	types: AlertTypeChoice;
}

/** What POST /api/alerts/telegram/link answers. */
export interface TelegramLinkStart {
	expiresAt: string;
	/** https://t.me/<bot>?start=<code> */
	url: string;
}

export function isAlertType(value: unknown): value is AlertType {
	return (
		typeof value === "string" &&
		(ALERT_TYPES as readonly string[]).includes(value)
	);
}

export function isEmailAlertType(value: unknown): value is EmailAlertType {
	return (
		typeof value === "string" &&
		(EMAIL_ALERT_TYPES as readonly string[]).includes(value)
	);
}
