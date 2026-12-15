/**
 * Alerts: short messages about the member's own activity, sent to a linked
 * Telegram chat or shown by the browser through Web Push. Both channels are
 * off until the server has their keys (packages/api/src/lib/alerts/config.ts),
 * and the settings section is left out while both are off.
 */

/** Every kind of alert, in the order the settings list them. */
export const ALERT_TYPES = ["reply", "follow", "following", "digest"] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

/** The label of each alert kind in the settings. */
export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
	reply: "Replies to your posts",
	follow: "New followers",
	following: "New posts from people you follow",
	digest: "A new digest is out",
};

/** One channel's choice: which alert kinds it gets. */
export type AlertTypeChoice = Record<AlertType, boolean>;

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
	push: MyPushAlerts | null;
	telegram: MyTelegramAlerts | null;
	/** The kinds this server sends now; the settings show only these. */
	types: AlertType[];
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
