import { MIN_SECRET_KEY_LENGTH } from "../secret-box.ts";

/**
 * Event webhooks and their settings. Off unless EVENT_WEBHOOKS_ENABLED is
 * exactly "true" and EVENT_WEBHOOKS_SECRET_KEY is long enough: the signing
 * secrets of members are sealed with that key before they are stored.
 */
export const EVENT_WEBHOOKS_ENV = "EVENT_WEBHOOKS_ENABLED";
export const EVENT_WEBHOOKS_KEY_ENV = "EVENT_WEBHOOKS_SECRET_KEY";

export type EnvSource = Record<string, string | undefined>;

export interface EventWebhooksConfig {
	secretKey: string;
}

export function eventWebhooksSwitchOn(
	source: EnvSource = process.env
): boolean {
	return source[EVENT_WEBHOOKS_ENV]?.trim() === "true";
}

/** The settings of event webhooks, or null while they are off. */
export function eventWebhooksConfig(
	source: EnvSource = process.env
): EventWebhooksConfig | null {
	const secretKey = source[EVENT_WEBHOOKS_KEY_ENV]?.trim() ?? "";
	return eventWebhooksSwitchOn(source) &&
		secretKey.length >= MIN_SECRET_KEY_LENGTH
		? { secretKey }
		: null;
}
