import { describe, expect, it } from "bun:test";
import type {
	EventWebhookDeliveryView,
	MyEventWebhook,
} from "@updatenight/types/event-webhooks";
import { renderToStaticMarkup } from "react-dom/server";
import { DeliveryRow } from "./deliveries-dialog";
import { EventWebhookSettings } from "./event-webhook-settings";
import { WebhookSecret } from "./webhook-secret";

const WEBHOOK: MyEventWebhook = {
	active: true,
	createdAt: "2026-12-30T12:00:00.000Z",
	events: ["news.published"],
	id: "66db00000000000000000001",
	url: "https://example.com/hook",
};

const DELIVERY: EventWebhookDeliveryView = {
	attempts: 2,
	createdAt: "2026-12-30T12:00:00.000Z",
	event: "news.published",
	eventId: "news.published:1",
	id: "66db00000000000000000002",
	nextTryAt: "2026-12-30T12:10:00.000Z",
	responseCode: 503,
	status: "pending",
};

const settings = (webhooks: MyEventWebhook[], limit = 5) =>
	renderToStaticMarkup(<EventWebhookSettings initial={{ limit, webhooks }} />);

describe("the webhooks section", () => {
	it("offers to add the first webhook", () => {
		const markup = settings([]);
		expect(markup).toContain("Add webhook");
		expect(markup).not.toContain("Send test");
	});

	it("shows a webhook with what it gets", () => {
		const markup = settings([WEBHOOK]);
		expect(markup).toContain(WEBHOOK.url);
		expect(markup).toContain("New stories");
		expect(markup).toContain("Send test");
		expect(markup).not.toContain("Turned off");
	});

	it("says when a webhook was turned off", () => {
		expect(settings([{ ...WEBHOOK, active: false }])).toContain("Turned off");
	});

	it("does not offer more than the limit", () => {
		expect(settings([WEBHOOK], 1)).not.toContain("Add webhook");
	});

	it("stays out until the browser has asked again", () => {
		expect(renderToStaticMarkup(<EventWebhookSettings initial={null} />)).toBe(
			""
		);
	});
});

describe("the parts", () => {
	it("shows the new secret with a way to put it away", () => {
		const markup = renderToStaticMarkup(
			<WebhookSecret onSaved={() => undefined} secret="whsec_abc" />
		);
		expect(markup).toContain("whsec_abc");
		expect(markup).toContain("I saved it");
	});

	it("shows the last answer and the next try of a delivery", () => {
		const markup = renderToStaticMarkup(<DeliveryRow delivery={DELIVERY} />);
		expect(markup).toContain("Waiting");
		expect(markup).toContain("Answer 503");
		expect(markup).toContain("Next try");
	});
});
