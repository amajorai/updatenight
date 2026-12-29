import { afterEach, describe, expect, it } from "bun:test";
import type {
	EventWebhookDeliveryView,
	MyEventWebhook,
} from "@updatenight/types/event-webhooks";
import {
	createEventWebhook,
	deleteEventWebhook,
	deliveryAnswer,
	EVENT_WEBHOOK_FAILED,
	loadEventWebhookDeliveries,
	loadMyEventWebhooks,
	readMyEventWebhooks,
	testEventWebhook,
} from "./event-webhooks";

const WEBHOOK: MyEventWebhook = {
	active: true,
	createdAt: "2026-12-30T12:00:00.000Z",
	events: ["news.published"],
	id: "66db00000000000000000001",
	url: "https://example.com/hook",
};
const DELIVERY: EventWebhookDeliveryView = {
	attempts: 1,
	createdAt: "2026-12-30T12:00:00.000Z",
	event: "webhook.test",
	eventId: "webhook.test:1",
	id: "66db00000000000000000002",
	nextTryAt: null,
	responseCode: 200,
	status: "delivered",
};

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function answerWith(status: number, body: unknown): string[] {
	const calls: string[] = [];
	globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
		calls.push(
			`${init?.method} ${new URL(String(input), "http://localhost").pathname}`
		);
		return Promise.resolve(Response.json(body, { status }));
	}) as unknown as typeof fetch;
	return calls;
}

describe("readMyEventWebhooks", () => {
	it("reads the list and keeps known events only", () => {
		expect(
			readMyEventWebhooks({
				limit: 5,
				webhooks: [{ ...WEBHOOK, events: ["news.published", "x"] }, {}],
			})
		).toEqual({ limit: 5, webhooks: [WEBHOOK] });
	});

	it("refuses another answer", () => {
		expect(readMyEventWebhooks(null)).toBeNull();
		expect(readMyEventWebhooks({ webhooks: [] })).toBeNull();
	});
});

describe("the calls", () => {
	it("tells off apart from a failed read", async () => {
		answerWith(404, { error: "Not found" });
		expect(await loadMyEventWebhooks()).toBe("off");
		answerWith(500, {});
		expect(await loadMyEventWebhooks()).toBeNull();
	});

	it("gives the secret of a new webhook", async () => {
		answerWith(201, { secret: "whsec_a", webhook: WEBHOOK });
		const created = await createEventWebhook({
			events: ["news.published"],
			url: WEBHOOK.url,
		});
		expect(created).toMatchObject({ secret: "whsec_a" });
	});

	it("passes on the reason of a refused address only", async () => {
		const input = { events: ["news.published" as const], url: "https://x.y" };
		answerWith(400, { error: "Use a public https address." });
		expect(await createEventWebhook(input)).toEqual({
			error: "Use a public https address.",
		});
		answerWith(500, { error: "MongoError" });
		expect(await createEventWebhook(input)).toEqual({
			error: EVENT_WEBHOOK_FAILED,
		});
	});

	it("counts a webhook that is already gone as removed", async () => {
		const calls = answerWith(404, { error: "Not found" });
		expect(await deleteEventWebhook(WEBHOOK.id)).toBe(true);
		expect(calls).toEqual([`DELETE /api/event-webhooks/${WEBHOOK.id}`]);
		answerWith(500, {});
		expect(await deleteEventWebhook(WEBHOOK.id)).toBe(false);
	});

	it("reads deliveries and a test", async () => {
		answerWith(200, { deliveries: [DELIVERY, { status: "x" }] });
		expect(await loadEventWebhookDeliveries(WEBHOOK.id)).toEqual([DELIVERY]);
		answerWith(200, { delivery: DELIVERY });
		expect(await testEventWebhook(WEBHOOK.id)).toEqual(DELIVERY);
	});
});

describe("deliveryAnswer", () => {
	it("says what came back", () => {
		expect(deliveryAnswer({ attempts: 1, responseCode: 500 })).toBe(
			"Answer 500"
		);
		expect(deliveryAnswer({ attempts: 2, responseCode: null })).toBe(
			"No answer"
		);
		expect(deliveryAnswer({ attempts: 0, responseCode: null })).toBe(
			"Not sent yet"
		);
	});
});
