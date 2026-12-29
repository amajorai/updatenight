import { describe, expect, it } from "bun:test";
import { EventWebhook } from "./event-webhook.model";
import {
	EVENT_WEBHOOK_DELIVERY_TTL_SECONDS,
	EventWebhookDelivery,
} from "./event-webhook-delivery.model";

const DAY_SECONDS = 24 * 60 * 60;

function indexOptions(
	model: typeof EventWebhook,
	keys: Record<string, number>
): unknown {
	return model.schema
		.indexes()
		.find(([found]) => JSON.stringify(found) === JSON.stringify(keys))?.[1];
}

describe("event webhook storage", () => {
	it("keeps one row per webhook and event", () => {
		expect(
			indexOptions(EventWebhookDelivery, { subscriptionId: 1, eventId: 1 })
		).toMatchObject({ unique: true });
	});

	it("drops deliveries after 30 days", () => {
		expect(EVENT_WEBHOOK_DELIVERY_TTL_SECONDS).toBe(30 * DAY_SECONDS);
		expect(indexOptions(EventWebhookDelivery, { createdAt: 1 })).toMatchObject({
			expireAfterSeconds: 30 * DAY_SECONDS,
		});
	});

	it("gives each webhook of a member its own place", () => {
		expect(indexOptions(EventWebhook, { userId: 1, slot: 1 })).toMatchObject({
			unique: true,
		});
	});

	it("starts switched on without failures, and refuses an unknown event", () => {
		const webhook = new EventWebhook({
			events: ["news.published"],
			secret: "v1:sealed",
			slot: 0,
			url: "https://example.com/hook",
			userId: "ada",
		});
		expect(webhook.validateSync()).toBeUndefined();
		expect(webhook.get("active")).toBe(true);
		expect(webhook.get("failureCount")).toBe(0);
		webhook.set("events", ["user.deleted"]);
		expect(webhook.validateSync()).toBeDefined();
	});
});
