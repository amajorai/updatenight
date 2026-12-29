/**
 * Event webhooks: a member gives an https address, and the server sends a
 * signed POST there when a story or a tool is published. Off until the server
 * switches it on (packages/api/src/lib/event-webhooks/config.ts).
 */

/** The events a webhook can ask for, in the order the settings list them. */
export const EVENT_WEBHOOK_EVENTS = [
	"news.published",
	"entry.published",
] as const;

export type EventWebhookEvent = (typeof EVENT_WEBHOOK_EVENTS)[number];

/** The event of the "Send test" button; nobody subscribes to it. */
export const EVENT_WEBHOOK_TEST_EVENT = "webhook.test";

export type EventWebhookSentEvent =
	| EventWebhookEvent
	| typeof EVENT_WEBHOOK_TEST_EVENT;

/** The label of each event in the settings. */
export const EVENT_WEBHOOK_LABELS: Record<EventWebhookSentEvent, string> = {
	"entry.published": "New tools, skills and MCP servers",
	"news.published": "New stories",
	"webhook.test": "Test",
};

/** How many webhooks one member can have. */
export const MAX_EVENT_WEBHOOKS = 5;
export const MAX_EVENT_WEBHOOK_URL_LENGTH = 2000;

/** One webhook as its owner sees it. The secret is never sent again. */
export interface MyEventWebhook {
	/** False after too many events in a row could not be delivered. */
	active: boolean;
	createdAt: string;
	events: EventWebhookEvent[];
	id: string;
	url: string;
}

/** The answer of GET /api/event-webhooks. */
export interface MyEventWebhooks {
	limit: number;
	webhooks: MyEventWebhook[];
}

/** The answer of POST /api/event-webhooks, the only one with the secret. */
export interface CreatedEventWebhook {
	secret: string;
	webhook: MyEventWebhook;
}

export const EVENT_WEBHOOK_DELIVERY_STATUSES = [
	"pending",
	"delivered",
	"failed",
] as const;

export type EventWebhookDeliveryStatus =
	(typeof EVENT_WEBHOOK_DELIVERY_STATUSES)[number];

/** One event sent, or still to send, to one webhook. */
export interface EventWebhookDeliveryView {
	attempts: number;
	createdAt: string;
	event: EventWebhookSentEvent;
	eventId: string;
	id: string;
	/** When the next try is due; null once it is delivered or failed. */
	nextTryAt: string | null;
	/** The HTTP status of the last answer; null when there was none. */
	responseCode: number | null;
	status: EventWebhookDeliveryStatus;
}

export function isEventWebhookEvent(
	value: unknown
): value is EventWebhookEvent {
	return EVENT_WEBHOOK_EVENTS.some((event) => event === value);
}
