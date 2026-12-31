import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { createHmac } from "node:crypto";
import { setRows } from "../../test-fixtures/set-rows.ts";
import {
	app,
	CAMPAIGN,
	CONTACT,
	contactRow,
	emails,
	expectNothingSecretLogged,
	OTHER_CONTACT,
	reads,
	resetDealsOwner,
	restoreDealsOwner,
	WEBHOOK_KEY,
	writes,
} from "./deals-owner.fixtures.ts";

beforeEach(resetDealsOwner);
afterEach(expectNothingSecretLogged);
afterAll(restoreDealsOwner);

function signedEvent(
	event: unknown,
	options: { key?: Buffer; timestamp?: number } = {}
) {
	const body = JSON.stringify(event);
	const id = "msg_test_1";
	const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
	const mac = createHmac("sha256", options.key ?? WEBHOOK_KEY)
		.update(`${id}.${timestamp}.${body}`)
		.digest("base64");
	return {
		body,
		headers: {
			"Content-Type": "application/json",
			"svix-id": id,
			"svix-timestamp": timestamp,
			"svix-signature": `v1,${mac}`,
		},
	};
}

function sendEvent(request: { body: string; headers: Record<string, string> }) {
	return app.request("/deals/email-events", {
		method: "POST",
		headers: request.headers,
		body: request.body,
	});
}

const BOUNCE = { type: "email.bounced", data: { email_id: "re_sent_1" } };
const COMPLAINT = { type: "email.complained", data: { email_id: "re_sent_1" } };

describe("email events webhook", () => {
	beforeEach(() => {
		setRows(emails, [
			{
				_id: "b00000000000000000000001",
				merchantContactId: CONTACT,
				campaignId: CAMPAIGN,
				providerId: "re_sent_1",
				status: "sent",
			},
			{
				_id: "b00000000000000000000002",
				merchantContactId: OTHER_CONTACT,
				campaignId: CAMPAIGN,
				providerId: "dry-run:optin-b00000000000000000000002.json",
				status: "dry-run",
			},
		]);
	});

	it("refuses an unsigned, wrongly signed, changed or stale event before any read", async () => {
		const good = signedEvent(BOUNCE);
		const requests = [
			{ body: good.body, headers: { "Content-Type": "application/json" } },
			signedEvent(BOUNCE, { key: Buffer.from("k".repeat(32)) }),
			{ ...good, body: good.body.replace("re_sent_1", "re_sent_2") },
			signedEvent(BOUNCE, { timestamp: Math.floor(Date.now() / 1000) - 3600 }),
		];
		for (const request of requests) {
			const response = await sendEvent(request);
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({ error: "Invalid signature" });
		}
		expect(reads).toEqual([]);
		expect(writes).toEqual([]);
	});

	it("fails closed without the webhook secret", async () => {
		process.env.DEALS_EMAIL_WEBHOOK_SECRET = "";
		expect((await sendEvent(signedEvent(BOUNCE))).status).toBe(400);
		expect(reads).toEqual([]);
	});

	it("marks a bounce on the email and its contact", async () => {
		const response = await sendEvent(signedEvent(BOUNCE));
		expect(await response.json()).toEqual({ ok: true, applied: true });
		expect(emails[0]?.status).toBe("bounced");
		expect(contactRow().bounced).toBe(true);
		expect(contactRow().bouncedAt).toBeInstanceOf(Date);
		expect(contactRow(OTHER_CONTACT).bounced).toBe(false);
	});

	it("marks a complaint and unsubscribes the contact", async () => {
		const response = await sendEvent(signedEvent(COMPLAINT));
		expect(await response.json()).toEqual({ ok: true, applied: true });
		expect(emails[0]?.status).toBe("complained");
		expect(contactRow().complained).toBe(true);
		expect(contactRow().optedOut).toBe(true);
		expect(contactRow().optedOutAt).toBeInstanceOf(Date);
	});

	it("marks every shop with the same address", async () => {
		contactRow(OTHER_CONTACT).email = contactRow().email;
		await sendEvent(signedEvent(BOUNCE));
		expect(contactRow(OTHER_CONTACT).bounced).toBe(true);
		await sendEvent(signedEvent(COMPLAINT));
		expect(contactRow(OTHER_CONTACT).complained).toBe(true);
		expect(contactRow(OTHER_CONTACT).optedOut).toBe(true);
	});

	it("keeps a complaint when a bounce of the same email follows", async () => {
		await sendEvent(signedEvent(COMPLAINT));
		await sendEvent(signedEvent(BOUNCE));
		expect(emails[0]?.status).toBe("complained");
	});

	it("changes nothing for an unknown email, a dry-run row or another event", async () => {
		for (const event of [
			{ type: "email.bounced", data: { email_id: "re_unknown" } },
			{
				type: "email.bounced",
				data: { email_id: "dry-run:optin-b00000000000000000000002.json" },
			},
			{ type: "email.delivered", data: { email_id: "re_sent_1" } },
			{ type: "email.opened", data: { email_id: "re_sent_1" } },
		]) {
			const response = await sendEvent(signedEvent(event));
			expect(await response.json()).toEqual({ ok: true, applied: false });
		}
		expect(writes).toEqual([]);
		expect(emails[0]?.status).toBe("sent");
	});
});
