import { describe, expect, it } from "bun:test";
import {
	EmailDeliveryError,
	MAX_ATTEMPTS,
	type OutgoingEmail,
	type ProviderDeps,
	providerIdempotencyKey,
	recipientDomain,
	sendWithUseSend,
	stableKey,
} from "./provider.ts";

const API_KEY = "us_test_key_never_real_0123456789";
const RECIPIENT = "success@simulator.amazonses.com";
const LINK =
	"https://api.updatenight.com/api/auth/verify-email?token=tok_secret";
const CODE = "482913";

const EMAIL: OutgoingEmail = {
	html: `<p>Code ${CODE}</p><a href="${LINK}">Confirm</a>`,
	idempotencyKey: `verify:user-1:${CODE}`,
	subject: "Your Update Night verification code",
	template: "verify-code",
	text: `Code ${CODE} ${LINK}`,
	to: RECIPIENT,
};

const CONFIG = { apiKey: API_KEY, url: "https://send.test.local/" };

interface Call {
	init: RequestInit;
	url: string;
}

/** A fetch that answers from a script of responses and records each call. */
function scriptedFetch(answers: (() => Promise<Response>)[]) {
	const calls: Call[] = [];
	const fetch = (url: string, init: RequestInit) => {
		calls.push({ init, url });
		const answer = answers[calls.length - 1] ?? answers.at(-1);
		if (!answer) {
			throw new Error("no scripted answer");
		}
		return answer();
	};
	return { calls, fetch };
}

const ok = () =>
	Promise.resolve(Response.json({ emailId: "em_1" }, { status: 200 }));
const status = (code: number, headers?: Record<string, string>) => () =>
	Promise.resolve(new Response("{}", { headers, status: code }));

function harness(answers: (() => Promise<Response>)[]) {
	const { calls, fetch } = scriptedFetch(answers);
	const logs: string[] = [];
	const waits: number[] = [];
	const deps: ProviderDeps = {
		fetch,
		log: (line) => logs.push(line),
		random: () => 0.5,
		sleep: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		},
	};
	return { calls, deps, logs, waits };
}

function headerOf(call: Call | undefined, name: string): string | undefined {
	const headers = call?.init.headers as Record<string, string> | undefined;
	return headers?.[name];
}

describe("sendWithUseSend", () => {
	it("posts once to the emails endpoint and returns the message id", async () => {
		const { calls, deps } = harness([ok]);
		const result = await sendWithUseSend(
			EMAIL,
			{ ...CONFIG, from: "Update Night <no-reply@updatenight.com>" },
			deps
		);
		expect(result).toEqual({ id: "em_1", status: "sent" });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe("https://send.test.local/api/v1/emails");
		expect(calls[0]?.init.method).toBe("POST");
		expect(headerOf(calls[0], "Authorization")).toBe(`Bearer ${API_KEY}`);
		const body = JSON.parse(String(calls[0]?.init.body));
		expect(body).toEqual({
			from: "Update Night <no-reply@updatenight.com>",
			html: EMAIL.html,
			subject: EMAIL.subject,
			text: EMAIL.text,
			to: RECIPIENT,
		});
	});

	it("uses the default URL and From, and sends replyTo only when set", async () => {
		const { calls, deps } = harness([ok]);
		await sendWithUseSend(
			EMAIL,
			{ apiKey: API_KEY, replyTo: "hello@updatenight.com" },
			deps
		);
		expect(calls[0]?.url).toBe("https://send.amajor.ai/api/v1/emails");
		const body = JSON.parse(String(calls[0]?.init.body));
		expect(body.from).toBe("Update Night <no-reply@updatenight.com>");
		expect(body.replyTo).toBe("hello@updatenight.com");
	});

	it("lets one mail set its own replyTo over the config's", async () => {
		const { calls, deps } = harness([ok]);
		await sendWithUseSend(
			{ ...EMAIL, replyTo: "buyer@vector.example.test" },
			{ apiKey: API_KEY, replyTo: "hello@updatenight.com" },
			deps
		);
		const body = JSON.parse(String(calls[0]?.init.body));
		expect(body.replyTo).toBe("buyer@vector.example.test");
	});

	it("sends a plain text mail without an html part", async () => {
		const { calls, deps } = harness([ok]);
		const { html: _html, ...plain } = EMAIL;
		const result = await sendWithUseSend(plain, CONFIG, deps);
		expect(result).toEqual({ id: "em_1", status: "sent" });
		const body = JSON.parse(String(calls[0]?.init.body));
		expect(body).not.toHaveProperty("html");
		expect(body.text).toBe(EMAIL.text);
	});

	it("sends a hashed idempotency key and a timeout signal", async () => {
		const { calls, deps } = harness([ok]);
		await sendWithUseSend(EMAIL, CONFIG, deps);
		const key = headerOf(calls[0], "Idempotency-Key");
		expect(key).toBe(providerIdempotencyKey(EMAIL.idempotencyKey));
		expect(key).not.toContain(CODE);
		expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
	});

	it("retries a 503 with backoff and keeps the same idempotency key", async () => {
		const { calls, deps, waits } = harness([status(503), status(503), ok]);
		const result = await sendWithUseSend(EMAIL, CONFIG, deps);
		expect(result.status).toBe("sent");
		expect(calls).toHaveLength(3);
		expect(waits).toEqual([600, 1200]);
		const keys = new Set(
			calls.map((call) => headerOf(call, "Idempotency-Key"))
		);
		expect(keys.size).toBe(1);
	});

	it("honours Retry-After on a 429", async () => {
		const { calls, deps, waits } = harness([
			status(429, { "retry-after": "2" }),
			ok,
		]);
		await sendWithUseSend(EMAIL, CONFIG, deps);
		expect(calls).toHaveLength(2);
		expect(waits).toEqual([2000]);
	});

	it("caps a long Retry-After", async () => {
		const { deps, waits } = harness([
			status(429, { "retry-after": "600" }),
			ok,
		]);
		await sendWithUseSend(EMAIL, CONFIG, deps);
		expect(waits).toEqual([5000]);
	});

	it("does not retry a 400", async () => {
		const { calls, deps } = harness([status(400), ok]);
		const error = await sendWithUseSend(EMAIL, CONFIG, deps).catch(
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(EmailDeliveryError);
		expect((error as EmailDeliveryError).status).toBe(400);
		expect(calls).toHaveLength(1);
	});

	it("does not retry a 403 (From outside the key's domain)", async () => {
		const { calls, deps } = harness([status(403), ok]);
		await expect(sendWithUseSend(EMAIL, CONFIG, deps)).rejects.toThrow("403");
		expect(calls).toHaveLength(1);
	});

	it("asks again about a mail that useSend is still working on", async () => {
		const conflict = (message: string) => () =>
			Promise.resolve(
				Response.json(
					{ error: { code: "NOT_UNIQUE", message } },
					{ status: 409 }
				)
			);
		const slow = harness([
			() => Promise.reject(new DOMException("too slow", "TimeoutError")),
			conflict("Request with same Idempotency-Key is in progress"),
			ok,
		]);
		expect(await sendWithUseSend(EMAIL, CONFIG, slow.deps)).toEqual({
			id: "em_1",
			status: "sent",
		});
		expect(slow.waits).toEqual([600, 3000]);
		const keys = slow.calls.map((call) => headerOf(call, "Idempotency-Key"));
		expect(new Set(keys).size).toBe(1);

		const other = harness([
			conflict("Idempotency-Key was used with another body"),
			ok,
		]);
		await expect(
			sendWithUseSend(EMAIL, CONFIG, other.deps)
		).rejects.toMatchObject({ status: 409 });
		expect(other.calls).toHaveLength(1);
	});

	it("gives up after three tries of 5xx", async () => {
		const { calls, deps } = harness([status(502)]);
		await expect(sendWithUseSend(EMAIL, CONFIG, deps)).rejects.toBeInstanceOf(
			EmailDeliveryError
		);
		expect(calls).toHaveLength(MAX_ATTEMPTS);
	});

	it("times out a hanging request and retries it", async () => {
		const hang = (_url: string, init: RequestInit) =>
			new Promise<Response>((_resolve, reject) => {
				init.signal?.addEventListener("abort", () =>
					reject(init.signal?.reason)
				);
			});
		let tries = 0;
		const logs: string[] = [];
		const error = await sendWithUseSend(EMAIL, CONFIG, {
			fetch: (url, init) => {
				tries += 1;
				return hang(url, init);
			},
			log: (line) => logs.push(line),
			sleep: () => Promise.resolve(),
			timeoutMs: 20,
		}).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(EmailDeliveryError);
		expect(tries).toBe(MAX_ATTEMPTS);
		expect(logs.some((line) => line.includes("timeout"))).toBe(true);
	});

	it("retries a network error", async () => {
		const { calls, deps } = harness([
			() => Promise.reject(new TypeError("fetch failed")),
			ok,
		]);
		const result = await sendWithUseSend(EMAIL, CONFIG, deps);
		expect(result.status).toBe("sent");
		expect(calls).toHaveLength(2);
	});

	it("skips without a key: one redacted line, no throw, no request", async () => {
		const { calls, deps, logs } = harness([ok]);
		const result = await sendWithUseSend(EMAIL, { apiKey: undefined }, deps);
		expect(result).toEqual({ reason: "no-api-key", status: "skipped" });
		expect(calls).toHaveLength(0);
		expect(logs).toEqual([
			"[email] USESEND_API_KEY is not set; skipped verify-code to @simulator.amazonses.com",
		]);
	});

	it("never logs the key, the address, a code or a link", async () => {
		const scenarios = [
			[status(503), status(429), ok],
			[status(400)],
			[status(500)],
			[() => Promise.reject(new TypeError(`fetch failed ${LINK}`))],
		];
		const logs: string[] = [];
		for (const answers of scenarios) {
			const run = harness(answers);
			await sendWithUseSend(EMAIL, CONFIG, run.deps).catch(
				(caught: unknown) => {
					logs.push(String(caught));
				}
			);
			logs.push(...run.logs);
		}
		const noKey = harness([ok]);
		await sendWithUseSend(EMAIL, {}, noKey.deps);
		logs.push(...noKey.logs);
		expect(logs.length).toBeGreaterThan(4);
		for (const line of logs) {
			expect(line).not.toContain(API_KEY);
			expect(line).not.toContain(RECIPIENT);
			expect(line).not.toContain(CODE);
			expect(line).not.toContain("tok_secret");
			expect(line).not.toContain("https://");
		}
	});
});

describe("helpers", () => {
	it("recipientDomain keeps only the domain", () => {
		expect(recipientDomain("Someone@Simulator.AmazonSES.com")).toBe(
			"@simulator.amazonses.com"
		);
		expect(recipientDomain("no-at-sign")).toBe("(no domain)");
	});

	it("stableKey hashes its parts and is stable", () => {
		const key = stableKey("verify", RECIPIENT, LINK);
		expect(key).toBe(stableKey("verify", RECIPIENT, LINK));
		expect(key.startsWith("verify:")).toBe(true);
		expect(key).not.toContain("tok_secret");
		expect(key).not.toBe(stableKey("verify", RECIPIENT, `${LINK}x`));
	});
});
