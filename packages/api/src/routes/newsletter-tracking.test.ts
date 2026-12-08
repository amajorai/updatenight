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
	const body = JSON.stringify({
		type: "email.delivered",
		data: { email_id: "p-1" },
	});
	const KEY = Buffer.from(WEBHOOK_SECRET.slice("whsec_".length), "base64");
	/** Headers as Resend signs them (Svix): base64 HMAC of "<id>.<s>.<body>". */
	function signedHeaders(
		payload: string,
		at = Math.floor(Date.now() / 1000),
		id = "msg_1"
	) {
		const signature = createHmac("sha256", KEY)
			.update(`${id}.${at}.${payload}`)
			.digest("base64");
		return {
			"svix-id": id,
			"svix-timestamp": String(at),
			"svix-signature": `v1,${signature}`,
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
			eventId: "msg_1",
			kind: "delivered",
			providerId: "p-1",
			hard: true,
			readerStatus: null,
			recipients: [],
		});
	});

	it("refuses a bad, stale, future or missing signature and a changed body", async () => {
		const now = Math.floor(Date.now() / 1000);
		const wrong = {
			...signedHeaders(body),
			"svix-signature": `v1,${Buffer.alloc(32).toString("base64")}`,
		};
		const { "svix-signature": _, ...unsigned } = signedHeaders(body);
		const { "svix-timestamp": __, ...untimed } = signedHeaders(body);
		const { "svix-id": ___, ...noId } = signedHeaders(body);
		for (const [payload, headers] of [
			[body, signedHeaders(body, now - 6 * 60)],
			[body, signedHeaders(body, now + 6 * 60)],
			[body, signedHeaders(body, now * 1000)],
			[body, wrong],
			[body.replace("p-1", "p-2"), signedHeaders(body)],
			[body, unsigned],
			[body, untimed],
			[body, noId],
		] as const) {
			const response = await send(payload, headers);
			expect(response.status).toBe(400);
		}
		expect(called("applyProviderEvent")).toHaveLength(0);
	});

	it("refuses everything when no secret is set", async () => {
		const secret = process.env.NEWSLETTER_EMAIL_WEBHOOK_SECRET;
		delete process.env.NEWSLETTER_EMAIL_WEBHOOK_SECRET;
		try {
			expect((await send(body, signedHeaders(body))).status).toBe(400);
		} finally {
			process.env.NEWSLETTER_EMAIL_WEBHOOK_SECRET = secret;
		}
	});

	it("passes a replayed event on with its call id, which applies it once", async () => {
		const headers = signedHeaders(body);
		answers.applyProviderEvent = true;
		await send(body, headers);
		// The id is remembered now (webhook-events.ts): the same call changes nothing.
		answers.applyProviderEvent = false;
		const again = await send(body, headers);
		expect(again.status).toBe(200);
		expect(await again.json()).toEqual({ ok: true, applied: false });
		expect(
			called("applyProviderEvent").map(
				(call) => (call.args[0] as { eventId: string }).eventId
			)
		).toEqual(["msg_1", "msg_1"]);
		const other = JSON.stringify({
			type: "email.opened",
			data: { email_id: "p-1" },
		});
		expect(
			await (await send(other, signedHeaders(other, undefined, "msg_2"))).json()
		).toEqual({
			ok: true,
			applied: false,
		});
	});

	it("refuses a body over the size limit", async () => {
		const big = JSON.stringify({
			type: "email.delivered",
			data: { email_id: "p-1", pad: "x".repeat(70_000) },
		});
		expect((await send(big, signedHeaders(big))).status).toBe(413);
	});
});
