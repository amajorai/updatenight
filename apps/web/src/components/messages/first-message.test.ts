import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { REFUSED, sendFirstMessage } from "./first-message";
import { unsentMessages } from "./message-state";

const CHAT = "chat-one";
const MESSAGE = { body: "Hello", clientId: "mine" };
const request = spyOn(globalThis, "fetch");
afterAll(() => mock.restore());

/** What the API answers to each path; a path without one loses its answer. */
let answers: Record<string, () => Response> = {};
let asked: string[] = [];

const START = "POST /api/messages/conversations";
const CONTACT = "GET /api/messages/with/bob";
const DETAIL = `GET /api/messages/conversations/${CHAT}`;

beforeEach(() => {
	answers = {};
	asked = [];
	unsentMessages.reset();
	request.mockReset();
	request.mockImplementation(((url: string, init?: RequestInit) => {
		const { pathname } = new URL(String(url), "https://api.example.test");
		const key = `${init?.method ?? "GET"} ${pathname}`;
		asked.push(key);
		const answer = answers[key];
		return answer
			? Promise.resolve(answer())
			: Promise.reject(new TypeError("Failed to fetch"));
	}) as unknown as typeof fetch);
});

const contact = (conversationId: string | null) => () =>
	Response.json({ conversationId, send: "waiting" });
const holding = (clientId: string) => () =>
	Response.json({ messages: [{ clientId, id: "one", mine: true }] });
const refusal = (status: number, error: string) => () =>
	Response.json({ error }, { status });

test("a sent message opens its conversation, without another question", async () => {
	answers[START] = () => Response.json({ conversationId: CHAT, message: {} });
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({
		conversationId: CHAT,
	});
	expect(asked).toEqual([START]);
});

test("a lost answer opens the conversation when the message is in it", async () => {
	answers[CONTACT] = contact(CHAT);
	answers[DETAIL] = holding("mine");
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({
		conversationId: CHAT,
	});
	expect(unsentMessages.get(CHAT)).toBeUndefined();
});

test("a server error is looked into as well", async () => {
	answers[START] = refusal(502, "Bad gateway");
	answers[CONTACT] = contact(CHAT);
	answers[DETAIL] = holding("mine");
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({
		conversationId: CHAT,
	});
});

test("it says Not sent when the message is not there", async () => {
	answers[CONTACT] = contact(null);
	const problem = "Not sent. Try again.";
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({ problem });

	// The other person wrote at that moment: a conversation, not this message.
	answers[CONTACT] = contact(CHAT);
	answers[DETAIL] = holding("another");
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({ problem });
});

test("it does not say Not sent when nobody can tell", async () => {
	const result = await sendFirstMessage("bob", MESSAGE);
	expect(result).toEqual({
		problem:
			"No answer, so it may have been sent. Try again, it won't arrive twice.",
	});
});

test("a changed text goes along, unsent, when the first one arrived", async () => {
	const error = "You can write again once your request is accepted.";
	answers[START] = refusal(409, error);
	answers[CONTACT] = contact(CHAT);
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({
		conversationId: CHAT,
	});
	expect(unsentMessages.get(CHAT)).toEqual([{ ...MESSAGE, problem: error }]);
});

test("a refused text stays in the dialog while there is no conversation", async () => {
	answers[START] = refusal(409, "You can write again later.");
	answers[CONTACT] = contact(null);
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({
		problem: "Not sent. Try again in a minute.",
	});
	expect(unsentMessages.get(CHAT)).toBeUndefined();
});

test("a clear refusal asks nothing more", async () => {
	for (const status of [403, 404]) {
		answers[START] = refusal(status, "No");
		expect(await sendFirstMessage("bob", MESSAGE)).toEqual({
			problem: REFUSED,
		});
	}
	answers[START] = refusal(429, "Too many");
	expect(await sendFirstMessage("bob", MESSAGE)).toEqual({
		problem: "That's a lot in a short time. Try again in a while.",
	});
	expect(asked).toEqual([START, START, START]);
});
