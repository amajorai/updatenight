import { describe, expect, it } from "bun:test";
import {
	redirectPair,
	silentUseSend,
} from "@updatenight/email/usesend.fixtures";
import {
	type HttpPost,
	type HttpPostInit,
	type NewsletterMessage,
	newsletterProvider,
	ProviderAnswerLostError,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
	ProviderUnavailableError,
	providerBlocker,
	UseSendNewsletterProvider,
} from "./provider.ts";
import { OutboxNewsletterProvider } from "./provider-outbox.ts";

const URL = "https://app.usesend.com/api/v1/emails";
const KEY = "us_test_key";

const message: NewsletterMessage = {
	from: "Update Night <digest@updatenight.com>",
	to: "reader@example.com",
	replyTo: "hello@updatenight.com",
	subject: "This week",
	html: "<p>Hi</p>",
	text: "Hi",
	headers: {
		"List-Unsubscribe": "<https://api.updatenight.com/api/newsletter/u/t>",
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	},
	idempotencyKey: "6b140cd6415d7ca1483db726",
};

interface Answer {
	body?: unknown;
	retryAfter?: string;
	status: number;
}

/** A transport that answers in order and keeps every request. */
function transport(answers: Answer[]) {
	const calls: { init: HttpPostInit; url: string }[] = [];
	const post: HttpPost = (url, init) => {
		calls.push({ url, init });
		const answer = answers.shift() ?? { status: 500 };
		return Promise.resolve({
			ok: answer.status >= 200 && answer.status < 300,
			status: answer.status,
			headers: {
				get: (name: string) =>
					name.toLowerCase() === "retry-after"
						? (answer.retryAfter ?? null)
						: null,
			},
			json: () => Promise.resolve(answer.body ?? null),
		});
	};
	const waits: number[] = [];
	const provider = new UseSendNewsletterProvider({
		apiKey: KEY,
		emailsUrl: URL,
		post,
		sleep: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		},
	});
	return { provider, calls, waits };
}

describe("UseSendNewsletterProvider", () => {
	it("posts one camelCase email with the key and the idempotency key", async () => {
		const { provider, calls } = transport([
			{ status: 200, body: { emailId: "em_1" } },
		]);
		expect(await provider.send(message)).toBe("em_1");
		expect(provider.name).toBe("usesend");
		const [call] = calls;
		expect(call?.url).toBe(URL);
		expect(call?.init.headers.Authorization).toBe(`Bearer ${KEY}`);
		expect(call?.init.headers["Idempotency-Key"]).toBe(message.idempotencyKey);
		expect(JSON.parse(call?.init.body ?? "{}")).toEqual({
			from: message.from,
			to: message.to,
			replyTo: message.replyTo,
			subject: message.subject,
			text: message.text,
			html: message.html,
			headers: message.headers,
		});
	});

	it("waits and tries a 429 again with the same key and body", async () => {
		const { provider, calls, waits } = transport([
			{ status: 429, retryAfter: "2" },
			{ status: 429 },
			{ status: 200, body: { emailId: "em_2" } },
		]);
		expect(await provider.send(message)).toBe("em_2");
		expect(waits).toEqual([2000, 2000]);
		expect(new Set(calls.map((call) => call.init.body)).size).toBe(1);
		expect(
			new Set(calls.map((call) => call.init.headers["Idempotency-Key"])).size
		).toBe(1);
	});

	it("gives up on a 429 that does not end", async () => {
		const { provider, calls } = transport(
			Array.from({ length: 9 }, () => ({ status: 429 }))
		);
		await expect(provider.send(message)).rejects.toBeInstanceOf(
			ProviderUnavailableError
		);
		expect(calls).toHaveLength(5);
	});

	it("treats 409 for our own key as already handed over", async () => {
		const { provider, calls } = transport([
			{ status: 409, body: { error: { code: "NOT_UNIQUE", message: "x" } } },
		]);
		await expect(provider.send(message)).rejects.toBeInstanceOf(
			ProviderDuplicateError
		);
		expect(calls).toHaveLength(1);
	});

	it("halts on a refused key or domain (401, 403)", async () => {
		for (const status of [401, 403]) {
			const { provider } = transport([
				{
					status,
					body: { error: { code: "FORBIDDEN", message: "reader@example.com" } },
				},
			]);
			const error = await provider
				.send(message)
				.catch((caught: unknown) => caught);
			expect(error).toBeInstanceOf(ProviderKeyError);
			// The code is kept, the message (which may quote an address) is not.
			expect(String(error)).toContain("FORBIDDEN");
			expect(String(error)).not.toContain("@");
		}
	});

	it("refuses one email on another 4xx, and is unavailable on 5xx", async () => {
		const bad = transport([
			{ status: 400, body: { error: { code: "BAD_REQUEST" } } },
		]);
		await expect(bad.provider.send(message)).rejects.toBeInstanceOf(
			ProviderRejectError
		);
		const down = transport([{ status: 500 }]);
		await expect(down.provider.send(message)).rejects.toBeInstanceOf(
			ProviderUnavailableError
		);
	});

	it("keeps the code of an answer only when it is in capitals", async () => {
		const cases: [string, string][] = [
			["BAD_REQUEST", "useSend answered 400 BAD_REQUEST"],
			["Bad_Request", "useSend answered 400"],
			["reader@example.com is refused", "useSend answered 400"],
		];
		for (const [code, words] of cases) {
			const { provider } = transport([
				{ status: 400, body: { error: { code } } },
			]);
			const error = await provider
				.send(message)
				.catch((caught: unknown) => caught);
			expect(error).toBeInstanceOf(ProviderRejectError);
			expect((error as Error).message).toBe(words);
		}
	});

	it("says the answer was lost for a 200 without an email id", async () => {
		for (const body of [
			{},
			null,
			{ emailId: "" },
			{ emailId: 7 },
			{ emailId: "x".repeat(201) },
		]) {
			const { provider, calls } = transport([{ status: 200, body }]);
			const error = await provider
				.send(message)
				.catch((caught: unknown) => caught);
			// useSend took the request: the email may go out, and it has no id.
			expect(error).toBeInstanceOf(ProviderAnswerLostError);
			// Callers that only ask "may it be tried again" still get a yes.
			expect(error).toBeInstanceOf(ProviderUnavailableError);
			expect(calls).toHaveLength(1);
		}
	});

	it("says the answer was lost when the wait ends on the timeout", async () => {
		// The real network call, against a server that takes the mail and
		// never answers.
		const silent = silentUseSend();
		try {
			const provider = new UseSendNewsletterProvider({
				apiKey: KEY,
				emailsUrl: `${silent.origin}/api/v1/emails`,
				timeoutMs: 300,
			});
			const error = await provider
				.send(message)
				.catch((caught: unknown) => caught);
			expect(error).toBeInstanceOf(ProviderAnswerLostError);
			expect(String(error)).not.toContain(KEY);
			expect(silent.asked()).toBe(1);
		} finally {
			await silent.stop();
		}
	});

	it("hides the request when the network fails", async () => {
		const provider = new UseSendNewsletterProvider({
			apiKey: KEY,
			emailsUrl: URL,
			post: () => Promise.reject(new Error(`token ${KEY}`)),
		});
		const error = await provider
			.send(message)
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderUnavailableError);
		expect(String(error)).not.toContain(KEY);
	});

	it("does not call an answer lost when useSend took nothing", async () => {
		const unreached = new UseSendNewsletterProvider({
			apiKey: KEY,
			emailsUrl: URL,
			post: () => Promise.reject(new Error("connection refused")),
		});
		const providers = [
			unreached,
			transport([{ status: 500 }]).provider,
			transport(Array.from({ length: 5 }, () => ({ status: 429 }))).provider,
		];
		for (const provider of providers) {
			const error = await provider
				.send(message)
				.catch((caught: unknown) => caught);
			expect(error).toBeInstanceOf(ProviderUnavailableError);
			expect(error).not.toBeInstanceOf(ProviderAnswerLostError);
		}
	});

	it("does not follow a redirect of useSend to another place", async () => {
		// The real network call, against two servers on this machine.
		const pair = redirectPair(307);
		try {
			const provider = new UseSendNewsletterProvider({
				apiKey: KEY,
				emailsUrl: `${pair.origin}/api/v1/emails`,
			});

			await expect(provider.send(message)).rejects.toBeInstanceOf(
				ProviderUnavailableError
			);
			expect(pair.asked()).toBe(1);
			// The issue (address, links) reached nobody else.
			expect(pair.arrived).toEqual([]);
		} finally {
			await pair.stop();
		}
	});

	it("sends nothing for a message no provider should get", async () => {
		const cases: Partial<NewsletterMessage>[] = [
			{ to: "two@example.com, three@example.com" },
			{ subject: " " },
			{ headers: {} },
			{ idempotencyKey: "" },
			{ idempotencyKey: "k".repeat(257) },
		];
		for (const change of cases) {
			const { provider, calls } = transport([]);
			await expect(
				provider.send({ ...message, ...change })
			).rejects.toBeInstanceOf(ProviderRejectError);
			expect(calls).toHaveLength(0);
		}
	});
});

describe("newsletterProvider", () => {
	it("is useSend by default and needs a key", () => {
		expect(providerBlocker({})).toBe("no provider key is set");
		expect(newsletterProvider({})).toBeNull();
		expect(newsletterProvider({ USESEND_API_KEY: KEY })?.name).toBe("usesend");
		expect(
			newsletterProvider({
				NEWSLETTER_USESEND_API_KEY: KEY,
				NEWSLETTER_PROVIDER: "usesend",
			})?.name
		).toBe("usesend");
	});

	it("refuses a useSend address that is not https", () => {
		expect(
			providerBlocker({
				USESEND_API_KEY: KEY,
				USESEND_URL: "http://mail.example.com",
			})
		).toBe("USESEND_URL must start with https://");
	});

	it("gives the outbox outside production only", () => {
		const outbox = newsletterProvider({
			NEWSLETTER_PROVIDER: "outbox",
			NEWSLETTER_OUTBOX_DIR: "/tmp/outbox-test",
			NODE_ENV: "development",
		});
		expect(outbox).toBeInstanceOf(OutboxNewsletterProvider);
		const production = {
			NEWSLETTER_PROVIDER: "outbox",
			NODE_ENV: "production",
		};
		expect(newsletterProvider(production)).toBeNull();
		expect(providerBlocker(production)).toBe(
			"NEWSLETTER_PROVIDER=outbox only works outside production"
		);
	});

	it("names a provider it does not know", () => {
		expect(
			providerBlocker({ NEWSLETTER_PROVIDER: "resend", USESEND_API_KEY: KEY })
		).toBe("NEWSLETTER_PROVIDER must be usesend or outbox");
	});
});
