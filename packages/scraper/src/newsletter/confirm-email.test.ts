import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { CONFIRM_SUBJECT, sendConfirmation } from "./confirm-email.ts";
import {
	ProviderAnswerLostError,
	ProviderBusyError,
	ProviderRejectError,
	ProviderUnavailableError,
} from "./provider.ts";
import {
	UseSendNewsletterProvider,
	type UseSendRequest,
	type UseSendResponse,
} from "./provider-usesend.ts";

const ADDRESS = "reader@example.com";
const input = {
	keys: { current: "a-made-up-secret-only-for-the-tests-0001" },
	now: new Date("2026-12-01T10:00:00.000Z"),
	settings: {
		apiUrl: "https://api.example.test",
		from: "Update Night <hello@example.test>",
		replyTo: "hello@example.test",
		siteUrl: "https://example.test",
	},
	subscriberId: "6b140cd6415d7ca1483db726",
	to: ADDRESS,
};

type Answer = UseSendResponse | "dropped" | "silent";

function answered(status: number, body: unknown): UseSendResponse {
	return {
		ok: status < 300,
		status,
		headers: { get: () => null },
		json: () => Promise.resolve(body),
	};
}

const sent = (emailId: string) => answered(200, { emailId });
const conflict = (message: string) =>
	answered(409, { error: { code: "NOT_UNIQUE", message } });

const logged = spyOn(console, "warn").mockImplementation(() => undefined);
afterEach(() => {
	logged.mockClear();
});

/** Sends one confirmation to a useSend that answers in this order. */
async function send(...answers: Answer[]) {
	const calls: UseSendRequest[] = [];
	const provider = new UseSendNewsletterProvider({
		apiKey: "us_test_key",
		post: (_url, init) => {
			calls.push(init);
			const answer = answers.shift() ?? "dropped";
			if (answer === "dropped") {
				return Promise.reject(new Error(`fetch failed for ${ADDRESS}`));
			}
			return answer === "silent"
				? new Promise<never>(() => undefined)
				: Promise.resolve(answer);
		},
		sleep: () => Promise.resolve(),
		timeoutMs: 20,
	});
	const result = await sendConfirmation(provider, input).catch(
		(error: unknown) => error
	);
	return { calls, result };
}

describe("sendConfirmation", () => {
	it("asks once when the mail is taken", async () => {
		const { calls, result } = await send(sent("em_1"));
		expect(result).toBe("em_1");
		expect(calls).toHaveLength(1);
		expect(JSON.parse(calls[0]?.body ?? "{}").subject).toBe(CONFIRM_SUBJECT);
		expect(logged).not.toHaveBeenCalled();
	});

	it("tries once more with the same key and the same mail, so useSend sends it once", async () => {
		const firsts: Answer[] = [
			"dropped",
			"silent",
			answered(200, {}),
			answered(500, {}),
			conflict("The request is in progress. Retry later."),
		];
		for (const first of firsts) {
			const { calls, result } = await send(first, sent("em_1"));
			expect(result).toBe("em_1");
			expect(calls).toHaveLength(2);
			const [one, two] = calls;
			expect(one?.headers["Idempotency-Key"]).toBeTruthy();
			expect(two?.headers).toEqual(one?.headers ?? {});
			// useSend refuses a known key with another body.
			expect(two?.body).toBe(one?.body ?? "");
		}
	});

	it("stops after the second try", async () => {
		const { calls, result } = await send("dropped", "dropped", sent("em_1"));
		expect(calls).toHaveLength(2);
		expect(result).toBeInstanceOf(ProviderUnavailableError);
		expect(result).not.toBeInstanceOf(ProviderAnswerLostError);
	});

	it("says the answer was lost when one of the tries may have been taken", async () => {
		const pairs: [Answer, Answer][] = [
			["silent", "dropped"],
			["dropped", "silent"],
			["dropped", conflict("Already used with a different payload")],
		];
		for (const [first, second] of pairs) {
			const { calls, result } = await send(first, second);
			expect(calls).toHaveLength(2);
			expect(result).toBeInstanceOf(ProviderAnswerLostError);
		}
	});

	it("does not ask again after a refusal, or when useSend is busy", async () => {
		const refused = await send(answered(422, {}), sent("em_1"));
		expect(refused.calls).toHaveLength(1);
		expect(refused.result).toBeInstanceOf(ProviderRejectError);

		const tooMany = Array.from({ length: 5 }, () => answered(429, {}));
		const busy = await send(...tooMany, sent("em_1"));
		expect(busy.calls).toHaveLength(5);
		expect(busy.result).toBeInstanceOf(ProviderBusyError);
	});

	it("logs the kind of the failure and never the address", async () => {
		await send("dropped", sent("em_1"));
		expect(logged.mock.calls).toEqual([
			[
				"[newsletter] a confirmation email failed, trying once more: ProviderUnavailableError",
			],
		]);
	});
});
