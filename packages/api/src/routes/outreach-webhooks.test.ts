import { beforeEach, describe, expect, it } from "bun:test";
import { createHmac } from "node:crypto";
import { hashEmail } from "@updatenight/scraper/outreach/address";
import { outreachConfigFromEnv } from "@updatenight/scraper/outreach/config";
import {
	MAX_MAIL_BYTES,
	readMailBody,
} from "@updatenight/scraper/outreach/inbound-mail";
import {
	FIXED_NOW,
	newTarget,
} from "@updatenight/scraper/outreach/memory-fixtures";
import { createMemoryOutreachStore } from "@updatenight/scraper/outreach/memory-store";
import type { SnsVerdict } from "@updatenight/scraper/outreach/sns";
import { createOutreachWebhooks } from "./outreach-webhooks.ts";

const SECRET = "outreach-inbound-test-secret-0123456789";
const PROSPECT = "founder@example-labs.dev";
const NOW_MS = FIXED_NOW.getTime();
const MINUTE = 60_000;

// The same vector is in scripts/ops/outreach-mail-worker.test.ts: the Worker
// makes this signature, and this route takes it.
const VECTOR_MAIL =
	"From: Reader <reader@example.test>\r\nTo: Sender <sender@example.test>\r\nSubject: Re: Your project\r\nMessage-ID: <vector-1@example.test>\r\n\r\nNo thanks.\r\n";
const VECTOR_SIGNATURE =
	"v1=92ab740232369e09042b11e742710b04aaf8e486601f5e07900715e0b4244a3c";

let memory = createMemoryOutreachStore({ now: () => FIXED_NOW });

/** What the signed SES notice of a test says. */
let notice: unknown = null;

function app(secret: string | undefined = SECRET) {
	const unused = () => Promise.reject(new Error("not used by this route"));
	return createOutreachWebhooks({
		config: () =>
			outreachConfigFromEnv({
				OUTREACH_INBOUND_SECRET: secret,
				OUTREACH_SNS_TOPIC_ARNS: "arn:aws:sns:us-east-1:000000000000:outreach",
			}),
		confirmSubscription: unused,
		inbound: () => null,
		now: () => FIXED_NOW,
		store: () => Promise.resolve(memory.store),
		verifySns: () => () =>
			Promise.resolve({
				message: {
					Message: JSON.stringify(notice),
					Type: "Notification",
				} as Extract<SnsVerdict, { ok: true }>["message"],
				ok: true,
			}),
	});
}

function mail(text: string, id = "<reply-1@example-labs.dev>"): string {
	return [
		`From: Founder <${PROSPECT}>`,
		"Subject: Re: Example",
		`Message-ID: ${id}`,
		"Content-Type: text/plain; charset=utf-8",
		"",
		text,
		"",
	].join("\r\n");
}

function sign(body: string, at: number, secret = SECRET): string {
	return `v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")}`;
}

function signed(body: string, at = NOW_MS, signature = sign(body, at)) {
	return {
		body,
		headers: {
			"content-type": "message/rfc822",
			"x-outreach-signature": signature,
			"x-outreach-timestamp": String(at),
		},
		method: "POST",
	};
}

/** A body that counts what is read of it, and names no length. */
function countedBody(totalBytes: number) {
	const chunk = new Uint8Array(64 * 1024);
	let read = 0;
	const stream = new ReadableStream<Uint8Array>({
		pull(controller) {
			if (read >= totalBytes) {
				controller.close();
				return;
			}
			read += chunk.byteLength;
			controller.enqueue(chunk);
		},
	});
	return { bytesRead: () => read, stream };
}

beforeEach(() => {
	memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
});

describe("a notice of SES about a mail we sent", () => {
	it("tells the Message-ID, so an answer from elsewhere finds its project", async () => {
		const target = await memory.store.insertTarget(newTarget(PROSPECT));
		await memory.store.updateTarget(target.id, { status: "contacted" });
		await memory.store.insertMessage({
			domain: target.domain,
			kind: "first",
			providerId: "p-1",
			segment: "P2",
			sentAt: FIXED_NOW,
			sentBy: null,
			status: "sent",
			subject: "Adding Example to Update Night?",
			targetId: target.id,
			templateId: "P2-first",
			toHash: target.emailHash,
			toMasked: target.emailMasked,
		});
		notice = {
			eventType: "Send",
			mail: {
				destination: [PROSPECT],
				headers: [{ name: "X-Usesend-Email-ID", value: "p-1" }],
				messageId: "0100018F00000000-Test-000000",
				timestamp: FIXED_NOW.toISOString(),
			},
		};
		const told = await app().request("/ses", { body: "{}", method: "POST" });
		expect(told.status).toBe(200);
		expect(memory.messages[0]?.mailId).toBe("0100018f00000000-test-000000");

		const answer = [
			"From: Founder <me@other-mailbox.example>",
			"Subject: A new subject",
			"Message-ID: <reply-2@other-mailbox.example>",
			"In-Reply-To: <0100018f00000000-test-000000@email.amazonses.com>",
			"",
			"No thanks.",
			"",
		].join("\r\n");
		await app().request("/mail", signed(answer));
		expect(memory.targets[0]?.status).toBe("stopped");
		expect(memory.replies[0]?.targetId).toBe(target.id);
	});
});

describe("mail from the Email Worker", () => {
	it("is refused while the secret is not set or too short", async () => {
		for (const secret of ["", "short"]) {
			const res = await app(secret).request("/mail", signed(mail("Hi")));
			expect(res.status).toBe(503);
		}
		expect(memory.replies).toEqual([]);
	});

	it("is taken with the Worker's own signature", async () => {
		const res = await app().request(
			"/mail",
			signed(VECTOR_MAIL, NOW_MS, VECTOR_SIGNATURE)
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			category: "opt-out",
			ok: true,
			status: "stored",
		});
	});

	it("stores a reply once, also when it is sent again", async () => {
		const body = mail("Sounds good, thanks.");
		const first = await app().request("/mail", signed(body));
		const again = await app().request("/mail", signed(body, NOW_MS + 1000));

		expect(await first.json()).toMatchObject({ status: "stored" });
		expect(await again.json()).toMatchObject({ status: "duplicate" });
		expect(memory.replies).toHaveLength(1);
		expect(JSON.stringify(memory.replies)).not.toContain(PROSPECT);
	});

	it("suppresses the sender of a no thanks and stops the target", async () => {
		await memory.store.insertTarget(newTarget(PROSPECT));
		await app().request("/mail", signed(mail("No thanks.")));

		expect(
			await memory.store.isSuppressed(hashEmail(PROSPECT), "example-labs.dev")
		).toBe(true);
		expect(memory.targets[0]?.status).toBe("stopped");
	});

	it("is refused with a wrong, missing or changed signature", async () => {
		const body = mail("Hi");
		const wrong = sign(body, NOW_MS, "another-inbound-test-secret-0123456789");
		const requests = [
			signed(body, NOW_MS, wrong),
			signed(body, NOW_MS, ""),
			signed(body, NOW_MS, "v1=00"),
			signed(`${body}more`, NOW_MS, sign(body, NOW_MS)),
			signed(body, NOW_MS, sign(body, NOW_MS + 1)),
			{ body, method: "POST" },
		];
		for (const init of requests) {
			expect((await app().request("/mail", init)).status).toBe(401);
		}
		expect(memory.replies).toEqual([]);
	});

	it("is refused when it was signed more than five minutes ago", async () => {
		const body = mail("Hi");
		const old = await app().request("/mail", signed(body, NOW_MS - 6 * MINUTE));
		expect(old.status).toBe(401);
		const late = await app().request(
			"/mail",
			signed(body, NOW_MS - 4 * MINUTE)
		);
		expect(late.status).toBe(200);
	});

	it("is refused by its stated length before a byte is read", async () => {
		const { stream } = countedBody(MAX_MAIL_BYTES);
		const headers = new Headers({
			"content-length": String(MAX_MAIL_BYTES + 1),
		});
		expect(await readMailBody({ body: stream, headers })).toBeNull();
		// Nobody took a reader, so nothing of the body was asked for.
		expect(stream.locked).toBe(false);
	});

	it("stops reading a body without a length at the limit", async () => {
		const { bytesRead, stream } = countedBody(MAX_MAIL_BYTES * 8);
		const { headers } = signed("x");
		const res = await app().request(
			new Request("https://api.example.test/mail", {
				body: stream,
				duplex: "half",
				headers,
				method: "POST",
			} as RequestInit)
		);
		expect(res.status).toBe(413);
		expect(bytesRead()).toBeLessThan(MAX_MAIL_BYTES * 2);
	});
});
