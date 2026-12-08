import { describe, expect, it } from "bun:test";
import type { ResendClient, ResendSendError } from "@updatenight/email/resend";
import {
	type NewsletterMessage,
	ProviderAnswerLostError,
	ProviderDuplicateError,
	ProviderKeyError,
	ProviderRejectError,
	ProviderUnavailableError,
} from "./provider.ts";
import {
	errorOfAnswer,
	ResendNewsletterProvider,
	retryDelay,
} from "./provider-resend.ts";

const message: NewsletterMessage = {
	from: "Update Night <hello@updatenight.com>",
	to: "auth-test@updatenight.com",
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
	| { error: ResendSendError }
	| { empty: true }
	| { throws: true }
	| { hangs: true };

interface Call {
	idempotencyKey: string | undefined;
	payload: Record<string, unknown>;
}

/** A client that answers in order and keeps every call. */
function fakeClient(answers: Answer[]) {
	const calls: Call[] = [];
	const send = (payload: unknown, options?: { idempotencyKey?: string }) => {
		calls.push({
			payload: payload as Record<string, unknown>,
			idempotencyKey: options?.idempotencyKey,
		});
		const answer = answers.shift() ?? {
			error: { name: "internal_server_error", statusCode: 500 },
		};
		if ("throws" in answer) {
			return Promise.reject(new Error(`fetch failed for ${message.to}`));
		}
		if ("hangs" in answer) {
			return new Promise<never>(() => undefined);
		}
		if ("empty" in answer) {
			return Promise.resolve({ data: null, error: null });
		}
		if ("id" in answer) {
			return Promise.resolve({ data: { id: answer.id }, error: null });
		}
		return Promise.resolve({ data: null, error: answer.error });
	};
	const client = { emails: { send } } as unknown as ResendClient;
	const waits: number[] = [];
	const provider = new ResendNewsletterProvider({
		apiKey: "re_test_key",
		client,
		timeoutMs: 20,
		sleep: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		},
	});
	return { provider, calls, waits };
}

describe("ResendNewsletterProvider", () => {
	it("hands one email over with the unsubscribe headers and the idempotency key", async () => {
		const { provider, calls } = fakeClient([{ id: "em_1" }]);
		expect(await provider.send(message)).toBe("em_1");
		expect(calls).toHaveLength(1);
		const [call] = calls;
		expect(call?.idempotencyKey).toBe(message.idempotencyKey);
		expect(call?.payload).toEqual({
			from: message.from,
			to: message.to,
			replyTo: message.replyTo,
			subject: message.subject,
			text: message.text,
			html: message.html,
			headers: message.headers,
		});
	});

	it("waits and tries a rate limit again with the same key", async () => {
		const limited = {
			error: { name: "rate_limit_exceeded", statusCode: 429 },
		};
		const { provider, calls, waits } = fakeClient([
			limited,
			limited,
			{ id: "em_2" },
		]);
		expect(await provider.send(message)).toBe("em_2");
		expect(calls.map((call) => call.idempotencyKey)).toEqual([
			message.idempotencyKey,
			message.idempotencyKey,
			message.idempotencyKey,
		]);
		expect(waits).toEqual([retryDelay(1), retryDelay(2)]);
	});

	it("gives up on a rate limit that does not end", async () => {
		const limited = {
			error: { name: "rate_limit_exceeded", statusCode: 429 },
		};
		const { provider, calls } = fakeClient(new Array(6).fill(limited));
		await expect(provider.send(message)).rejects.toBeInstanceOf(
			ProviderUnavailableError
		);
		expect(calls).toHaveLength(5);
	});

	it("says the answer was lost when the wait ends or no id comes", async () => {
		const slow = fakeClient([{ hangs: true }]);
		await expect(slow.provider.send(message)).rejects.toBeInstanceOf(
			ProviderAnswerLostError
		);
		const empty = fakeClient([{ empty: true }]);
		await expect(empty.provider.send(message)).rejects.toBeInstanceOf(
			ProviderAnswerLostError
		);
	});

	it("hides the request when the network fails", async () => {
		const { provider } = fakeClient([{ throws: true }]);
		const error = await provider.send(message).catch((caught) => caught);
		expect(error).toBeInstanceOf(ProviderUnavailableError);
		expect(error).not.toBeInstanceOf(ProviderAnswerLostError);
		expect(String(error.message)).not.toContain(message.to);
	});

	it("sends nothing for a message no provider should get", async () => {
		const cases: Partial<NewsletterMessage>[] = [
			{ to: "two@updatenight.com, three@updatenight.com" },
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
					"List-Unsubscribe": "<mailto:leave@updatenight.com>",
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
			const { provider, calls } = fakeClient([]);
			await expect(
				provider.send({ ...message, ...change })
			).rejects.toBeInstanceOf(ProviderRejectError);
			expect(calls).toHaveLength(0);
		}
	});

	it("refuses to start without a key", () => {
		expect(() => new ResendNewsletterProvider({ apiKey: " " })).toThrow(
			"The newsletter has no provider key"
		);
	});
});

describe("errorOfAnswer", () => {
	it("treats the same key with another body as already handed over", () => {
		expect(
			errorOfAnswer({ name: "invalid_idempotent_request", statusCode: 409 })
		).toBeInstanceOf(ProviderDuplicateError);
	});

	it("halts on a refused key, sender or quota", () => {
		for (const error of [
			{ name: "missing_api_key", statusCode: 401 },
			{ name: "invalid_api_key", statusCode: 403 },
			{ name: "invalid_from_address", statusCode: 403 },
			{ name: "validation_error", statusCode: 403 },
			{ name: "daily_quota_exceeded", statusCode: 429 },
		]) {
			expect(errorOfAnswer(error)).toBeInstanceOf(ProviderKeyError);
		}
	});

	it("tries again on a busy or failing Resend", () => {
		for (const error of [
			{ name: "concurrent_idempotent_requests", statusCode: 409 },
			{ name: "application_error" },
			{ name: "internal_server_error", statusCode: 500 },
		]) {
			const answer = errorOfAnswer(error);
			expect(answer).toBeInstanceOf(ProviderUnavailableError);
		}
	});

	it("refuses one email on any other answer, naming only the code", () => {
		const answer = errorOfAnswer({
			name: "validation_error",
			statusCode: 422,
			message: `Invalid \`to\` field: ${message.to}`,
		});
		expect(answer).toBeInstanceOf(ProviderRejectError);
		expect(answer.message).toBe("Resend answered validation_error");
		expect(errorOfAnswer({ name: "<b>odd</b>", statusCode: 422 }).message).toBe(
			"Resend answered an error"
		);
	});
});
