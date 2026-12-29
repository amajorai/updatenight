import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import {
	type EventWebhookDeliveryStatus,
	type EventWebhookDeliveryView,
	type EventWebhookEvent,
	type EventWebhookSentEvent,
	isEventWebhookEvent,
	MAX_EVENT_WEBHOOKS,
	type MyEventWebhook,
} from "@updatenight/types/event-webhooks";
import { connectedDb } from "../connected-db.ts";
import type { DeliveryResult, WebhookTarget } from "./deliver.ts";
import type { WebhookEvent } from "./events.ts";

/** The webhooks of one member. Every call is limited to their owner. */

interface WebhookRow {
	_id: unknown;
	active: boolean;
	createdAt: Date;
	events: string[];
	url: string;
}

interface DeliveryRow {
	_id: unknown;
	attempts: number;
	createdAt: Date;
	event: EventWebhookSentEvent;
	eventId: string;
	nextTryAt?: Date | null;
	responseCode?: number | null;
	status: EventWebhookDeliveryStatus;
}

/** Everything but the sealed secret. */
const WEBHOOK_FIELDS = "active createdAt events url";
const DELIVERY_FIELDS =
	"attempts createdAt event eventId nextTryAt responseCode status";

function webhookView(row: WebhookRow): MyEventWebhook {
	return {
		active: row.active,
		createdAt: row.createdAt.toISOString(),
		events: row.events.filter(isEventWebhookEvent),
		id: String(row._id),
		url: row.url,
	};
}

function deliveryView(row: DeliveryRow): EventWebhookDeliveryView {
	return {
		attempts: row.attempts,
		createdAt: row.createdAt.toISOString(),
		event: row.event,
		eventId: row.eventId,
		id: String(row._id),
		nextTryAt:
			row.status === "pending" ? (row.nextTryAt?.toISOString() ?? null) : null,
		responseCode: row.responseCode ?? null,
		status: row.status,
	};
}

export async function listWebhooks(userId: string): Promise<MyEventWebhook[]> {
	const { EventWebhook } = await connectedDb();
	const rows = await EventWebhook.find({ userId })
		.select(WEBHOOK_FIELDS)
		.sort({ createdAt: 1 })
		.lean<WebhookRow[]>();
	return rows.map(webhookView);
}

/** The new webhook, or null when the member has as many as allowed. */
export async function createWebhook(input: {
	events: EventWebhookEvent[];
	/** Sealed. */
	secret: string;
	url: string;
	userId: string;
}): Promise<MyEventWebhook | null> {
	const { EventWebhook } = await connectedDb();
	const taken = new Set<unknown>(
		await EventWebhook.distinct("slot", { userId: input.userId })
	);
	for (let slot = 0; slot < MAX_EVENT_WEBHOOKS; slot += 1) {
		if (taken.has(slot)) {
			continue;
		}
		try {
			const created = await EventWebhook.create({ ...input, slot });
			return webhookView(created);
		} catch (error) {
			// Another request took this place a moment ago: try the next.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
	}
	return null;
}

/** Removes a webhook with its deliveries; false when there is none. */
export async function deleteWebhook(
	userId: string,
	id: string
): Promise<boolean> {
	const { EventWebhook, EventWebhookDelivery } = await connectedDb();
	const { deletedCount } = await EventWebhook.deleteOne({ _id: id, userId });
	if (deletedCount === 0) {
		return false;
	}
	await EventWebhookDelivery.deleteMany({ subscriptionId: id });
	return true;
}

/** Where to send, with the sealed secret; null when it is not theirs. */
export async function webhookTarget(
	userId: string,
	id: string
): Promise<WebhookTarget | null> {
	const { EventWebhook } = await connectedDb();
	return await EventWebhook.findOne({ _id: id, userId })
		.select("active secret url")
		.lean<WebhookTarget | null>();
}

/** The newest deliveries; null when the webhook is not theirs. */
export async function listDeliveries(
	userId: string,
	id: string,
	limit: number
): Promise<EventWebhookDeliveryView[] | null> {
	const { EventWebhook, EventWebhookDelivery } = await connectedDb();
	if (!(await EventWebhook.exists({ _id: id, userId }))) {
		return null;
	}
	const rows = await EventWebhookDelivery.find({ subscriptionId: id })
		.select(DELIVERY_FIELDS)
		.sort({ createdAt: -1 })
		.limit(limit)
		.lean<DeliveryRow[]>();
	return rows.map(deliveryView);
}

/**
 * Stores a test before it is sent. Without a next try the job leaves it
 * alone: a test is sent once, by the request that asked for it.
 */
export async function addTestDelivery(
	id: string,
	{ body, event, eventId }: WebhookEvent
): Promise<string> {
	const { EventWebhookDelivery } = await connectedDb();
	const created = await EventWebhookDelivery.create({
		attempts: 1,
		body,
		event,
		eventId,
		subscriptionId: id,
	});
	return String(created._id);
}

/** Stores how a test ended; a delivered one turns the webhook on again. */
export async function finishTestDelivery(
	webhookId: string,
	deliveryId: string,
	result: DeliveryResult
): Promise<EventWebhookDeliveryView | null> {
	const { EventWebhook, EventWebhookDelivery } = await connectedDb();
	const row = await EventWebhookDelivery.findOneAndUpdate(
		{ _id: deliveryId },
		{ $set: result },
		{ new: true }
	).lean<DeliveryRow | null>();
	if (result.status === "delivered") {
		await EventWebhook.updateOne(
			{ _id: webhookId },
			{ $set: { active: true, failureCount: 0 } }
		);
	}
	return row ? deliveryView(row) : null;
}
