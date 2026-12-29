import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";

const env = {
	EMAIL_FROM: "Update Night <no-reply@updatenight.com>",
	EMAIL_REPLY_TO: "hello@updatenight.com",
	USESEND_API_KEY: "us_test_key_never_real_0123456789",
	USESEND_URL: "https://send.test.local",
};
mock.module("@updatenight/env/server", () => ({ env }));

const { deliver } = await import("./send.ts");

const RECIPIENT = "success@simulator.amazonses.com";
const EMAIL = { html: "<p>Hi</p>", subject: "Hello", text: "Hi" };
const META = { idempotencyKey: "test:1", template: "welcome" };
const realFetch = globalThis.fetch;

function answerWith(status: number) {
	const calls: { body: Record<string, unknown>; url: string }[] = [];
	globalThis.fetch = ((url: string, init: RequestInit) => {
		calls.push({ body: JSON.parse(String(init.body)), url });
		return Promise.resolve(
			Response.json(status === 200 ? { emailId: "em_9" } : {}, { status })
		);
	}) as typeof fetch;
	return calls;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("deliver", () => {
	it("sends with the env's From, Reply-To and URL", async () => {
		const calls = answerWith(200);
		const result = await deliver(RECIPIENT, EMAIL, META);
		expect(result).toEqual({ id: "em_9", status: "sent" });
		expect(calls[0]?.url).toBe("https://send.test.local/api/v1/emails");
		expect(calls[0]?.body.from).toBe(env.EMAIL_FROM);
		expect(calls[0]?.body.replyTo).toBe(env.EMAIL_REPLY_TO);
	});

	it("hands the headers of the mail to useSend, and none when there are none", async () => {
		const calls = answerWith(200);
		const headers = { "List-Unsubscribe": "<https://api.test/u/1>" };
		await deliver(RECIPIENT, EMAIL, { ...META, headers });
		await deliver(RECIPIENT, EMAIL, META);
		expect(calls[0]?.body.headers).toEqual(headers);
		expect(calls[1]?.body).not.toHaveProperty("headers");
	});

	it("reports a refusal instead of throwing, so mail never breaks a request", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => undefined);
		answerWith(403);
		const result = await deliver(RECIPIENT, EMAIL, META);
		expect(result).toMatchObject({ status: "failed", statusCode: 403 });
		warn.mockRestore();
	});
});
