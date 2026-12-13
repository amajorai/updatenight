import { describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import {
	deliveryOfUseSendCall,
	isUseSendDelivery,
	signatureOfUseSendCall,
	USESEND_WEBHOOK_TOLERANCE_MS,
} from "./usesend-webhook.ts";

// useSend makes its secrets as "whsec_" and 64 hex characters.
const SECRET = `whsec_${"ab12".repeat(16)}`;
const NOW = new Date("2026-12-12T02:00:00.000Z");
const BODY = JSON.stringify({
	id: "call_1",
	type: "email.bounced",
	data: { id: "em_1", to: ["reader@example.com"] },
});

function signed(
	body = BODY,
	at = NOW.getTime(),
	secret = SECRET
): { signature: string; timestamp: string } {
	const timestamp = String(at);
	return {
		timestamp,
		signature: signatureOfUseSendCall(secret, timestamp, body),
	};
}

describe("signatureOfUseSendCall", () => {
	it("is v1= and the hex HMAC of <timestamp>.<body>, keyed by the whole secret", () => {
		const digest = createHmac("sha256", SECRET)
			.update(`1765504800000.${BODY}`)
			.digest("hex");
		expect(signatureOfUseSendCall(SECRET, "1765504800000", BODY)).toBe(
			`v1=${digest}`
		);
	});
});

describe("isUseSendDelivery", () => {
	it("takes a call signed just now", () => {
		expect(
			isUseSendDelivery({ body: BODY, now: NOW, secret: SECRET, ...signed() })
		).toBe(true);
		// Within the tolerance on either side.
		for (const drift of [-USESEND_WEBHOOK_TOLERANCE_MS, 60_000]) {
			expect(
				isUseSendDelivery({
					body: BODY,
					now: NOW,
					secret: SECRET,
					...signed(BODY, NOW.getTime() + drift),
				})
			).toBe(true);
		}
	});

	it("refuses a stale, future or seconds timestamp", () => {
		for (const at of [
			NOW.getTime() - USESEND_WEBHOOK_TOLERANCE_MS - 1,
			NOW.getTime() + USESEND_WEBHOOK_TOLERANCE_MS + 1,
			Math.floor(NOW.getTime() / 1000),
		]) {
			expect(
				isUseSendDelivery({
					body: BODY,
					now: NOW,
					secret: SECRET,
					...signed(BODY, at),
				})
			).toBe(false);
		}
	});

	it("refuses a changed body, another secret or a bad signature", () => {
		const good = signed();
		const cases = [
			{ ...good, body: BODY.replace("em_1", "em_2") },
			{
				...signed(BODY, NOW.getTime(), `whsec_${"cd34".repeat(16)}`),
				body: BODY,
			},
			{ ...good, body: BODY, signature: good.signature.replace("v1=", "v2=") },
			{ ...good, body: BODY, signature: good.signature.slice(3) },
			{ ...good, body: BODY, signature: `v1=${"0".repeat(64)}` },
			{ ...good, body: BODY, signature: `${good.signature}00` },
		];
		for (const delivery of cases) {
			expect(isUseSendDelivery({ ...delivery, now: NOW, secret: SECRET })).toBe(
				false
			);
		}
	});

	it("fails closed without a secret, signature or timestamp", () => {
		const good = signed();
		for (const secret of [undefined, "", "not-a-whsec-secret", "whsec_short"]) {
			expect(isUseSendDelivery({ body: BODY, now: NOW, secret, ...good })).toBe(
				false
			);
		}
		expect(
			isUseSendDelivery({
				body: BODY,
				now: NOW,
				secret: SECRET,
				signature: undefined,
				timestamp: good.timestamp,
			})
		).toBe(false);
		expect(
			isUseSendDelivery({
				body: BODY,
				now: NOW,
				secret: SECRET,
				signature: good.signature,
				timestamp: undefined,
			})
		).toBe(false);
	});
});

describe("deliveryOfUseSendCall", () => {
	it("reads the useSend headers in any case", () => {
		const good = signed();
		const headers = new Headers({
			"X-UseSend-Signature": good.signature,
			"X-UseSend-Timestamp": good.timestamp,
		});
		const delivery = deliveryOfUseSendCall(headers, BODY, SECRET, NOW);
		expect(delivery.signature).toBe(good.signature);
		expect(delivery.timestamp).toBe(good.timestamp);
		expect(isUseSendDelivery(delivery)).toBe(true);
	});
});
