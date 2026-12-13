import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import {
	signClickToken,
	signManageToken,
	signOpenToken,
} from "@updatenight/db/newsletter-tokens";
import {
	answers,
	called,
	DELIVERY,
	KEYS,
	READER,
	request,
	resetRoutes,
	restoreEnv,
	SITE,
	WEBHOOK_SECRET,
} from "./newsletter.fixtures.ts";
import { TRANSPARENT_GIF } from "./newsletter-tracking.ts";

beforeEach(resetRoutes);
afterAll(restoreEnv);

describe("tracking links", () => {
	it("answers the pixel with a GIF that is never cached, whatever the token", async () => {
		const token = signOpenToken(KEYS, { deliveryId: DELIVERY });
		for (const path of [
			`/newsletter/o/${token}.gif`,
			"/newsletter/o/garbage.gif",
		]) {
			const response = await request(path);
			expect(response.status).toBe(200);
			expect(response.headers.get("content-type")).toBe("image/gif");
			expect(response.headers.get("cache-control")).toContain("no-store");
			expect(new Uint8Array(await response.arrayBuffer())).toEqual(
				TRANSPARENT_GIF
			);
		}
		expect(TRANSPARENT_GIF.byteLength).toBe(43);
		expect(called("recordOpen").map((call) => call.args[0])).toEqual([
			token,
			"garbage",
		]);
	});

	it("redirects a click to what the scraper read from the issue, else to the site", async () => {
		const token = signClickToken(KEYS, { deliveryId: DELIVERY, linkIndex: 1 });
		answers.recordClick = "https://example.com/news";
		const hit = await request(
			`/newsletter/c/${token}?url=https://evil.example`
		);
		expect(hit.status).toBe(302);
		expect(hit.headers.get("location")).toBe("https://example.com/news");
		expect(hit.headers.get("referrer-policy")).toBe("no-referrer");
		answers.recordClick = null;
		const miss = await request("/newsletter/c/garbage");
		expect(miss.headers.get("location")).toBe(SITE);
	});

	it("a GET of the one-click address leads to the page, a POST unsubscribes", async () => {
		const token = signManageToken(KEYS, {
			subscriberId: READER,
			deliveryId: DELIVERY,
		});
		const page = await request(`/newsletter/u/${token}`);
		expect(page.status).toBe(302);
		expect(page.headers.get("location")).toBe(
			`${SITE}/newsletter/unsubscribe?token=${token}`
		);
		const forged = await request("/newsletter/u/n1.m.forged");
		expect(forged.headers.get("location")).toBe(
			`${SITE}/newsletter/unsubscribe`
		);
		expect(called("unsubscribeReader")).toHaveLength(0);
		answers.unsubscribeReader = { ok: true, value: { unsubscribed: true } };
		const oneClick = await request(`/newsletter/u/${token}`, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: "List-Unsubscribe=One-Click",
		});
		expect(oneClick.status).toBe(200);
		expect(called("unsubscribeReader")[0]?.args[0]).toBe(token);
	});
});

describe("provider webhook", () => {
	const eventBody = (type: string, id = "p-1", call = "call_1") =>
		JSON.stringify({
			id: call,
			type,
			version: "2026-01-18",
			createdAt: "2026-12-12T02:00:00.000Z",
			teamId: 1,
			data: { id, status: "DELIVERED", from: "hello@updatenight.com", to: [] },
			attempt: 1,
		});
	const body = eventBody("email.delivered");
	/** Headers as useSend signs them: v1= and the hex HMAC of "<ms>.<body>". */
	function signedHeaders(payload: string, at = Date.now()) {
		const signature = createHmac("sha256", WEBHOOK_SECRET)
			.update(`${at}.${payload}`)
			.digest("hex");
		return {
			"X-UseSend-Signature": `v1=${signature}`,
			"X-UseSend-Timestamp": String(at),
			"X-UseSend-Event": "email.delivered",
			"X-UseSend-Call": "call_1",
			"Content-Type": "application/json",
		};
	}
	const send = (payload: string, headers: Record<string, string>) =>
		request("/newsletter/events", { method: "POST", headers, body: payload });

	it("applies a signed event with the call id", async () => {
		answers.applyProviderEvent = true;
		const response = await send(body, signedHeaders(body));
		expect(await response.json()).toEqual({ ok: true, applied: true });
		expect(called("applyProviderEvent")[0]?.args[0]).toEqual({
			eventId: "call_1",
			kind: "delivered",
			providerId: "p-1",
			hard: true,
			readerStatus: null,
			recipients: [],
		});
	});

	it("refuses a bad, stale, future or missing signature and a changed body", async () => {
		const now = Date.now();
		const wrong = {
			...signedHeaders(body),
			"X-UseSend-Signature": `v1=${"0".repeat(64)}`,
		};
		const { "X-UseSend-Signature": _, ...unsigned } = signedHeaders(body);
		const { "X-UseSend-Timestamp": __, ...untimed } = signedHeaders(body);
		for (const [payload, headers] of [
			[body, signedHeaders(body, now - 6 * 60 * 1000)],
			[body, signedHeaders(body, now + 6 * 60 * 1000)],
			[body, signedHeaders(body, Math.floor(now / 1000))],
			[body, wrong],
			[body.replace("p-1", "p-2"), signedHeaders(body)],
			[body, unsigned],
			[body, untimed],
		] as const) {
			const response = await send(payload, headers);
			expect(response.status).toBe(401);
		}
		expect(called("applyProviderEvent")).toHaveLength(0);
	});

	it("refuses everything when no secret is set", async () => {
		const secret = process.env.NEWSLETTER_EMAIL_WEBHOOK_SECRET;
		delete process.env.NEWSLETTER_EMAIL_WEBHOOK_SECRET;
		try {
			expect((await send(body, signedHeaders(body))).status).toBe(401);
		} finally {
			process.env.NEWSLETTER_EMAIL_WEBHOOK_SECRET = secret;
		}
	});

	it("passes a replayed event on with its call id, which applies it once", async () => {
		answers.applyProviderEvent = true;
		await send(body, signedHeaders(body));
		// The id is remembered now (webhook-events.ts): the same call changes nothing.
		answers.applyProviderEvent = false;
		const again = await send(body, signedHeaders(body));
		expect(again.status).toBe(200);
		expect(await again.json()).toEqual({ ok: true, applied: false });
		expect(
			called("applyProviderEvent").map(
				(call) => (call.args[0] as { eventId: string }).eventId
			)
		).toEqual(["call_1", "call_1"]);
		const other = eventBody("email.opened", "p-1", "call_2");
		expect(await (await send(other, signedHeaders(other))).json()).toEqual({
			ok: true,
			applied: false,
		});
	});

	it("answers useSend's test call without applying anything", async () => {
		const test = JSON.stringify({
			id: "call_3",
			type: "webhook.test",
			data: { test: true, webhookId: "wh_1", sentAt: "2026-12-12T02:00:00Z" },
			attempt: 1,
		});
		const response = await send(test, signedHeaders(test));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true, applied: false });
		expect(called("applyProviderEvent")).toHaveLength(0);
	});

	it("refuses a body over the size limit", async () => {
		const big = JSON.stringify({
			id: "call_4",
			type: "email.delivered",
			data: { id: "p-1", pad: "x".repeat(70_000) },
		});
		expect((await send(big, signedHeaders(big))).status).toBe(413);
	});
});
