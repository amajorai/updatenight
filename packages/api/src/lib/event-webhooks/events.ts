import type {
	EventWebhookEvent,
	EventWebhookSentEvent,
} from "@updatenight/types/event-webhooks";

/**
 * What an event says. The data is a few of the fields that GET /api/news and
 * GET /api/entries answer to anybody, under the same names.
 */

export type ItemKind = "entry" | "news";

export const ITEM_EVENTS: Record<ItemKind, EventWebhookEvent> = {
	entry: "entry.published",
	news: "news.published",
};

export const EVENT_FIELDS: Record<ItemKind, readonly string[]> = {
	entry: [
		"_id",
		"kind",
		"slug",
		"name",
		"tagline",
		"homepageUrl",
		"repoUrl",
		"categories",
		"tags",
		"pricing",
		"publishedAt",
	],
	news: [
		"_id",
		"title",
		"summary",
		"sourceUrl",
		"sourceName",
		"postedAt",
		"topics",
		"category",
		"image",
	],
};

/** A stored story or entry, as the job reads it. */
export interface StoredItem {
	_id: unknown;
	createdAt?: Date;
	publishedAt?: Date;
	status?: string;
	updatedAt?: Date;
	[field: string]: unknown;
}

export interface WebhookEvent {
	/** When it was published, as well as the database can say. */
	at: Date;
	body: string;
	event: EventWebhookSentEvent;
	eventId: string;
}

function eventBody(
	eventId: string,
	event: EventWebhookSentEvent,
	at: Date,
	data: Record<string, unknown>
): string {
	return JSON.stringify({
		id: eventId,
		type: event,
		createdAt: at.toISOString(),
		data,
	});
}

export function itemEvent(
	kind: ItemKind,
	item: StoredItem,
	at: Date
): WebhookEvent {
	const event = ITEM_EVENTS[kind];
	const id = String(item._id);
	const data: Record<string, unknown> = {};
	for (const field of EVENT_FIELDS[kind]) {
		const value = field === "_id" ? id : item[field];
		if (value !== undefined && value !== null) {
			data[field] = value;
		}
	}
	const eventId = `${event}:${id}`;
	return { at, body: eventBody(eventId, event, at, data), event, eventId };
}

/** The event of the "Send test" button. `unique` keeps two tests apart. */
export function testEvent(unique: string, now: Date): WebhookEvent {
	const event = "webhook.test";
	const eventId = `${event}:${unique}`;
	return {
		at: now,
		body: eventBody(eventId, event, now, {
			message: "This is a test from Update Night.",
		}),
		event,
		eventId,
	};
}
