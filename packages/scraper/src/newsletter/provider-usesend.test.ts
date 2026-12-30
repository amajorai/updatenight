import { describe, expect, it } from "bun:test";
import {
	type NewsletterMessage,
	ProviderAnswerLostError,
	ProviderBusyError,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
	ProviderUnavailableError,
} from "./provider.ts";
import {
	emailsUrlOfUseSend,
	errorOfAnswer,
	idempotencyKeyForUseSend,
	retryDelay,
	UseSendNewsletterProvider,
	type UseSendRequest,
	type UseSendResponse,
} from "./provider-usesend.ts";

const message: NewsletterMessage = {
	from: "Update Night <hello@updatenight.com>",
	to: "auth-test@example.com",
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

type Answer =
	| { id: string }
	| { status: number; body?: unknown; retryAfter?: string }
	| { empty: true }
	| { throws: true }
	| { hangs: true };

interface Call {
	init: UseSendRequest;
	url: string;
}

function response(
	status: number,
	body: unknown,
	retryAfter?: string
): UseSendResponse {
	return {
		ok: status >= 200 && status < 300,
		status,
		headers: {
			get: (name: string) =>
				name.toLowerCase() === "retry-after" ? (retryAfter ?? null) : null,
		},
		json: () =>
			body === undefined
				? Promise.reject(new Error("no body"))
				: Promise.resolve(body),
	};
}

/** A transport that answers in order and keeps every call. */
function fakeUseSend(answers: Answer[], url?: string) {
	const calls: Call[] = [];
	const post = (target: string, init: UseSendRequest) => {
		calls.push({ url: target, init });
		const answer = answers.shift() ?? { status: 500 };
		if ("throws" in answer) {
			return Promise.reject(new Error(`fetch failed for ${message.to}`));
		}
		if ("hangs" in answer) {
			return new Promise<never>(() => undefined);
		}
		if ("empty" in answer) {
			return Promise.resolve(response(200, {}));
		}
		if ("id" in answer) {
			return Promise.resolve(response(200, { emailId: answer.id }));
		}
		return Promise.resolve(
			response(answer.status, answer.body, answer.retryAfter)
		);
	};
	const waits: number[] = [];
	const provider = new UseSendNewsletterProvider({
		apiKey: "us_test_key",
		post,
		url,
		timeoutMs: 20,
		sleep: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		},
	});
	return { provider, calls, waits };
}

describe("UseSendNewsletterProvider", () => {
	it("posts one email to useSend with the unsubscribe headers and a hashed key", async () => {
		const { provider, calls } = fakeUseSend([{ id: "em_1" }]);
		expect(provider.name).toBe("usesend");
		expect(await provider.send(message)).toBe("em_1");
		expect(calls).toHaveLength(1);
		const [call] = calls;
		expect(call?.url).toBe("https://send.amajor.ai/api/v1/emails");
		expect(call?.init.method).toBe("POST");
		expect(call?.init.headers).toEqual({
			Authorization: "Bearer us_test_key",
			"Content-Type": "application/json",
			"Idempotency-Key": idempotencyKeyForUseSend(message.idempotencyKey),
		});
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

	it("never posts anywhere but a useSend address", () => {
		expect(emailsUrlOfUseSend()).toBe("https://send.amajor.ai/api/v1/emails");
		expect(emailsUrlOfUseSend(" https://mail.example.com// ")).toBe(
			"https://mail.example.com/api/v1/emails"
		);
		const key = idempotencyKeyForUseSend(message.idempotencyKey);
		expect(key).not.toContain(message.idempotencyKey);
		expect(key.length).toBeLessThanOrEqual(256);
	});

	it("waits and tries a rate limit again with the same key", async () => {
		const { provider, calls, waits } = fakeUseSend([
			{ status: 429, retryAfter: "2" },
			{ status: 429 },
			{ id: "em_2" },
		]);
		expect(await provider.send(message)).toBe("em_2");
		const keys = calls.map((call) => call.init.headers["Idempotency-Key"]);
		expect(new Set(keys).size).toBe(1);
		expect(keys).toHaveLength(3);
		expect(waits).toEqual([2000, retryDelay(2)]);
	});

	it("gives up on a rate limit that does not end", async () => {
		const { provider, calls } = fakeUseSend(new Array(6).fill({ status: 429 }));
		await expect(provider.send(message)).rejects.toBeInstanceOf(
			ProviderBusyError
		);
		expect(calls).toHaveLength(5);
	});

	it("says the answer was lost when the wait ends or no id comes", async () => {
		const slow = fakeUseSend([{ hangs: true }]);
		await expect(slow.provider.send(message)).rejects.toBeInstanceOf(
			ProviderAnswerLostError
		);
		const empty = fakeUseSend([{ empty: true }]);
		await expect(empty.provider.send(message)).rejects.toBeInstanceOf(
			ProviderAnswerLostError
		);
	});

	it("hides the request when the network fails", async () => {
		const { provider } = fakeUseSend([{ throws: true }]);
		const error = await provider.send(message).catch((caught) => caught);
		expect(error).toBeInstanceOf(ProviderUnavailableError);
		expect(error).not.toBeInstanceOf(ProviderAnswerLostError);
		expect(String(error.message)).not.toContain(message.to);
		expect(String(error.message)).not.toContain("us_test_key");
	});

	it("sorts each refusal for the send loop", async () => {
		const cases: [Answer, new (...args: never[]) => Error][] = [
			[{ status: 401 }, ProviderKeyError],
			[
				{ status: 403, body: { error: { code: "FORBIDDEN" } } },
				ProviderKeyError,
			],
			[
				{
					status: 409,
					body: {
						error: {
							code: "NOT_UNIQUE",
							message: "Idempotency-Key already used with a different payload",
						},
					},
				},
				ProviderDuplicateError,
			],
			[{ status: 500 }, ProviderUnavailableError],
			[
				{ status: 400, body: { error: { code: "BAD_REQUEST" } } },
				ProviderRejectError,
			],
		];
		for (const [answer, kind] of cases) {
			const { provider, calls } = fakeUseSend([answer]);
			await expect(provider.send(message)).rejects.toBeInstanceOf(kind);
			expect(calls).toHaveLength(1);
		}
	});

	it("sends nothing for a message no provider should get", async () => {
		const cases: Partial<NewsletterMessage>[] = [
			{ to: "two@example.com, three@example.com" },
			{ subject: " " },
			{ headers: {} },
			// RFC 8058: the web address and the one-click post, both.
			{
				headers: {
					"List-Unsubscribe":
						"<https://api.updatenight.com/api/newsletter/u/t>",
				},
			},
			{
				headers: {
					"List-Unsubscribe": "<mailto:leave@example.com>",
					"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
				},
			},
			{
				headers: {
					"List-Unsubscribe": "<http://api.updatenight.com/api/newsletter/u/t>",
					"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
				},
			},
			{ idempotencyKey: "" },
			{ idempotencyKey: "k".repeat(257) },
		];
		for (const change of cases) {
			const { provider, calls } = fakeUseSend([]);
			await expect(
				provider.send({ ...message, ...change })
			).rejects.toBeInstanceOf(ProviderRejectError);
			expect(calls).toHaveLength(0);
		}
	});

	it("refuses to start without a key", () => {
		expect(() => new UseSendNewsletterProvider({ apiKey: " " })).toThrow(
			"The newsletter has no provider key"
		);
	});
});

describe("errorOfAnswer", () => {
	const refusal = {
		code: "an error",
		inProgress: false,
		retryAfterMs: null,
	};

	it("treats the same key with another body as already handed over", () => {
		expect(
			errorOfAnswer({ ...refusal, code: "NOT_UNIQUE", status: 409 })
		).toBeInstanceOf(ProviderDuplicateError);
	});

	it("tries again while the same key is still being worked on", () => {
		const answer = errorOfAnswer({
			...refusal,
			code: "NOT_UNIQUE",
			inProgress: true,
			status: 409,
		});
		// It has the email, so it counts, and it may be asked for again.
		expect(answer).toBeInstanceOf(ProviderAnswerLostError);
		expect(answer).toBeInstanceOf(ProviderUnavailableError);
		expect(answer).not.toBeInstanceOf(ProviderDuplicateError);
	});

	it("halts on a refused key or sending domain", () => {
		for (const status of [401, 403]) {
			expect(errorOfAnswer({ ...refusal, status })).toBeInstanceOf(
				ProviderKeyError
			);
		}
	});

	it("tries again on a busy or failing useSend", () => {
		for (const status of [429, 500, 502, 503]) {
			expect(errorOfAnswer({ ...refusal, status })).toBeInstanceOf(
				ProviderUnavailableError
			);
		}
	});

	it("refuses one email on any other answer, naming only the code", () => {
		const answer = errorOfAnswer({
			...refusal,
			code: "BAD_REQUEST",
			status: 400,
		});
		expect(answer).toBeInstanceOf(ProviderRejectError);
		expect(answer.message).toBe("useSend answered 400 (BAD_REQUEST)");
	});
});
