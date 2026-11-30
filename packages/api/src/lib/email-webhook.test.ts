import { describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import {
	deliveryOf,
	EMAIL_WEBHOOK_TOLERANCE_SECONDS,
	emailEventOf,
	isSignedDelivery,
	type SignedDelivery,
} from "./email-webhook.ts";

const KEY = Buffer.from("deals-email-webhook-test-key-0123456789");
const SECRET = `whsec_${KEY.toString("base64")}`;
const OTHER_SECRET = `whsec_${Buffer.from("another-key-another-key-another-key").toString("base64")}`;
const NOW = new Date("2026-12-01T08:00:00.000Z");
const TIMESTAMP = String(Math.floor(NOW.getTime() / 1000));
const ID = "msg_2abcDEF";
const BODY = JSON.stringify({
	type: "email.bounced",
	data: { email_id: "re_123", to: ["deals@acme.com"] },
});

function sign(
	id: string,
	timestamp: string,
	body: string,
	key: Buffer = KEY
): string {
	const mac = createHmac("sha256", key)
		.update(`${id}.${timestamp}.${body}`)
		.digest("base64");
	return `v1,${mac}`;
}

function delivery(overrides: Partial<SignedDelivery> = {}): SignedDelivery {
	return {
		id: ID,
		timestamp: TIMESTAMP,
		body: BODY,
		secret: SECRET,
		now: NOW,
		signature: sign(ID, TIMESTAMP, BODY),
		...overrides,
	};
}

describe("email webhook signature", () => {
	it("accepts a delivery signed with the secret", () => {
		expect(isSignedDelivery(delivery())).toBe(true);
	});

	it("accepts one valid signature in a list (key rotation)", () => {
		const other = sign(ID, TIMESTAMP, BODY, Buffer.from("x".repeat(32)));
		expect(
			isSignedDelivery(
				delivery({ signature: `${other} ${sign(ID, TIMESTAMP, BODY)}` })
			)
		).toBe(true);
	});

	it("refuses a changed body, id or timestamp", () => {
		expect(
			isSignedDelivery(delivery({ body: BODY.replace("re_123", "re_999") }))
		).toBe(false);
		expect(isSignedDelivery(delivery({ id: "msg_other" }))).toBe(false);
		const later = String(Number(TIMESTAMP) + 1);
		expect(isSignedDelivery(delivery({ timestamp: later }))).toBe(false);
	});

	it("refuses a signature made with another secret", () => {
		expect(isSignedDelivery(delivery({ secret: OTHER_SECRET }))).toBe(false);
	});

	it("refuses a missing or unusable secret", () => {
		for (const secret of [
			undefined,
			"",
			"   ",
			"whsec_",
			"whsec_!!!not-base64!!!",
			// A secret without the prefix is not a signing secret.
			KEY.toString("base64"),
			// Too short to be a key.
			`whsec_${Buffer.from("short").toString("base64")}`,
		]) {
			expect(isSignedDelivery(delivery({ secret }))).toBe(false);
		}
	});

	it("refuses missing headers", () => {
		expect(isSignedDelivery(delivery({ id: undefined }))).toBe(false);
		expect(isSignedDelivery(delivery({ timestamp: undefined }))).toBe(false);
		expect(isSignedDelivery(delivery({ signature: undefined }))).toBe(false);
		expect(isSignedDelivery(delivery({ signature: "" }))).toBe(false);
	});

	it("refuses a signature in another shape", () => {
		const mac = sign(ID, TIMESTAMP, BODY).slice(3);
		for (const signature of [
			mac,
			`v2,${mac}`,
			`v1,${mac.slice(0, -4)}`,
			"v1,",
			"v1",
			`v1 ${mac}`,
		]) {
			expect(isSignedDelivery(delivery({ signature }))).toBe(false);
		}
	});

	it("refuses a delivery outside the time tolerance (replay)", () => {
		const old = String(Number(TIMESTAMP) - EMAIL_WEBHOOK_TOLERANCE_SECONDS - 1);
		const early = String(
			Number(TIMESTAMP) + EMAIL_WEBHOOK_TOLERANCE_SECONDS + 1
		);
		for (const timestamp of [old, early]) {
			expect(
				isSignedDelivery(
					delivery({ timestamp, signature: sign(ID, timestamp, BODY) })
				)
			).toBe(false);
		}
		const edge = String(Number(TIMESTAMP) - EMAIL_WEBHOOK_TOLERANCE_SECONDS);
		expect(
			isSignedDelivery(
				delivery({ timestamp: edge, signature: sign(ID, edge, BODY) })
			)
		).toBe(true);
	});

	it("refuses a timestamp that is not a plain number of seconds", () => {
		for (const timestamp of ["", "0", "-5", "1e9", "abc", `${TIMESTAMP}.5`]) {
			expect(
				isSignedDelivery(
					delivery({ timestamp, signature: sign(ID, timestamp, BODY) })
				)
			).toBe(false);
		}
	});

	it("reads the svix and the standard header names", () => {
		const signature = sign(ID, TIMESTAMP, BODY);
		const svix = new Headers({
			"svix-id": ID,
			"svix-timestamp": TIMESTAMP,
			"svix-signature": signature,
		});
		const standard = new Headers({
			"webhook-id": ID,
			"webhook-timestamp": TIMESTAMP,
			"webhook-signature": signature,
		});
		expect(isSignedDelivery(deliveryOf(svix, BODY, SECRET, NOW))).toBe(true);
		expect(isSignedDelivery(deliveryOf(standard, BODY, SECRET, NOW))).toBe(
			true
		);
		expect(isSignedDelivery(deliveryOf(new Headers(), BODY, SECRET, NOW))).toBe(
			false
		);
	});
});

describe("email event", () => {
	it("reads a bounce and a complaint", () => {
		expect(emailEventOf(BODY)).toEqual({
			kind: "bounced",
			providerId: "re_123",
		});
		expect(
			emailEventOf(
				JSON.stringify({ type: "email.complained", data: { email_id: "re_9" } })
			)
		).toEqual({ kind: "complained", providerId: "re_9" });
	});

	it("ignores every other event and every other shape", () => {
		for (const body of [
			JSON.stringify({ type: "email.sent", data: { email_id: "re_1" } }),
			JSON.stringify({ type: "email.delivered", data: { email_id: "re_1" } }),
			JSON.stringify({ type: "email.opened", data: { email_id: "re_1" } }),
			JSON.stringify({ type: "constructor", data: { email_id: "re_1" } }),
			JSON.stringify({ type: "__proto__", data: { email_id: "re_1" } }),
			JSON.stringify({ type: "email.bounced", data: {} }),
			JSON.stringify({ type: "email.bounced", data: { email_id: 12 } }),
			JSON.stringify({ type: "email.bounced", data: { email_id: "" } }),
			JSON.stringify({
				type: "email.bounced",
				data: { email_id: "x".repeat(201) },
			}),
			JSON.stringify({ type: "email.bounced" }),
			JSON.stringify(["email.bounced"]),
			"null",
			"not json",
			"",
		]) {
			expect(emailEventOf(body)).toBeNull();
		}
	});
});
