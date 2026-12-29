import { describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import { eventWebhooksConfig } from "./config.ts";
import {
	newWebhookSecret,
	openWebhookSecret,
	sealWebhookSecret,
	signatureHeader,
	webhookHeaders,
} from "./signing.ts";

const KEY = "k".repeat(32);
const SECRET = "whsec_test";
const BODY = '{"id":"news.published:1"}';
const SECRET_SHAPE = /^whsec_[A-Za-z0-9_-]{43}$/;

describe("the switch of event webhooks", () => {
	it("is on only with exactly true and a key that is long enough", () => {
		const on = {
			EVENT_WEBHOOKS_ENABLED: "true",
			EVENT_WEBHOOKS_SECRET_KEY: KEY,
		};
		expect(eventWebhooksConfig(on)).toEqual({ secretKey: KEY });
		expect(eventWebhooksConfig({})).toBeNull();
		for (const value of ["1", "TRUE", "yes", "false", ""]) {
			expect(
				eventWebhooksConfig({ ...on, EVENT_WEBHOOKS_ENABLED: value })
			).toBeNull();
		}
		expect(
			eventWebhooksConfig({ ...on, EVENT_WEBHOOKS_SECRET_KEY: "short" })
		).toBeNull();
		expect(eventWebhooksConfig({ EVENT_WEBHOOKS_ENABLED: "true" })).toBeNull();
	});
});

describe("signing a webhook", () => {
	it("signs the time and the body with the secret", () => {
		const expected = createHmac("sha256", SECRET)
			.update(`1767052800.${BODY}`)
			.digest("hex");
		expect(signatureHeader(SECRET, BODY, 1_767_052_800)).toBe(
			`t=1767052800,v1=${expected}`
		);
	});

	it("names the event and the delivery next to the signature", () => {
		const headers = webhookHeaders({
			body: BODY,
			deliveryId: "d1",
			event: "news.published",
			now: new Date("2026-12-30T00:00:00.900Z"),
			secret: SECRET,
		});
		const seconds = Date.parse("2026-12-30T00:00:00Z") / 1000;
		expect(headers).toMatchObject({
			"content-type": "application/json",
			"UpdateNight-Delivery": "d1",
			"UpdateNight-Event": "news.published",
			"UpdateNight-Signature": signatureHeader(SECRET, BODY, seconds),
		});
	});

	it("makes a new secret each time and stores it sealed", () => {
		const secret = newWebhookSecret();
		expect(secret).toMatch(SECRET_SHAPE);
		expect(newWebhookSecret()).not.toBe(secret);
		const sealed = sealWebhookSecret(secret, KEY);
		expect(sealed).not.toContain(secret);
		expect(openWebhookSecret(sealed, KEY)).toBe(secret);
		expect(() => openWebhookSecret(sealed, "x".repeat(32))).toThrow();
	});
});
