import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type {
	ConversationDetail,
	DirectMessageItem,
	SentMessage,
} from "@updatenight/types";
import { sentMessages, unsentMessages } from "./message-state";
import {
	forgetSends,
	forgetSent,
	openQueues,
	queueMessage,
	settleSent,
} from "./send-queue";

const CHAT = "chat-one";
const request = spyOn(globalThis, "fetch");
afterAll(() => mock.restore());

/** One request on its way: what it carried, and how to answer it. */
interface Call {
	answer: (response: Response) => void;
	body: { body: string; clientId: string };
	fail: () => void;
	url: string;
}
let calls: Call[] = [];

beforeEach(() => {
	calls = [];
	sentMessages.reset();
	unsentMessages.reset();
	request.mockReset();
	request.mockImplementation(((url: string, init: RequestInit) => {
		const { promise, reject, resolve } = Promise.withResolvers<Response>();
		calls.push({
			answer: resolve,
			body: JSON.parse(String(init.body)),
			fail: () => reject(new TypeError("Failed to fetch")),
			url: String(url),
		});
		return promise;
	}) as unknown as typeof fetch);
});

const draft = (clientId: string) => ({
	body: `text ${clientId}`,
	clientId,
	problem: null,
});
const stored = (clientId: string, minute = 0): DirectMessageItem => ({
	body: `text ${clientId}`,
	clientId,
	id: `id-${clientId}`,
	mine: true,
	sentAt: `2026-01-01T10:${String(minute).padStart(2, "0")}:00.000Z`,
});
const arrived = (clientId: string) => {
	const sent: SentMessage = {
		conversationId: CHAT,
		message: stored(clientId),
	};
	return Response.json(sent, { status: 201 });
};
const list = (
	messages: DirectMessageItem[],
	hasOlder = false
): ConversationDetail => ({
	blocked: false,
	hasOlder,
	id: CHAT,
	messages,
	person: { handle: null, image: null, name: "Bob" },
	request: false,
	send: "yes",
});
const callAt = (at: number): Call => {
	const call = calls[at];
	if (!call) {
		throw new Error(`there is no request ${at}`);
	}
	return call;
};
/** Everything that waits for a finished promise has run. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a message waits for the one before it", async () => {
	const first = queueMessage(CHAT, draft("a"));
	const second = queueMessage(CHAT, draft("b"));
	await settled();
	expect(calls.map((call) => call.body.clientId)).toEqual(["a"]);

	callAt(0).answer(arrived("a"));
	await first;
	await settled();
	expect(calls.map((call) => call.body.clientId)).toEqual(["a", "b"]);

	callAt(1).answer(arrived("b"));
	await second;
	expect(sentMessages.get(CHAT)).toEqual([stored("a"), stored("b")]);
	expect(unsentMessages.get(CHAT)).toEqual([]);
});

test("the next one is sent when the one before it failed", async () => {
	const first = queueMessage(CHAT, draft("a"));
	const second = queueMessage(CHAT, draft("b"));
	await settled();
	callAt(0).fail();
	expect(await first).toBe(false);
	await settled();
	callAt(1).answer(arrived("b"));
	await second;

	expect(unsentMessages.get(CHAT)).toEqual([
		{ ...draft("a"), problem: "Not sent." },
	]);
	expect(sentMessages.get(CHAT)).toEqual([stored("b")]);
});

test("another conversation does not wait, and an empty queue is dropped", async () => {
	const here = queueMessage(CHAT, draft("a"));
	const there = queueMessage("chat-two", draft("b"));
	await settled();
	expect(calls).toHaveLength(2);
	expect(openQueues()).toBe(2);

	callAt(1).answer(arrived("b"));
	await there;
	expect(openQueues()).toBe(1);
	callAt(0).fail();
	await here;
	expect(openQueues()).toBe(0);
});

test("a message is always in one of the two lists", async () => {
	const seen: boolean[] = [];
	const look = () => {
		const ids = [
			...(sentMessages.get(CHAT) ?? []),
			...(unsentMessages.get(CHAT) ?? []),
		].map((item) => item.clientId);
		seen.push(ids.includes("a"));
	};
	const stops = [sentMessages.subscribe(look), unsentMessages.subscribe(look)];
	const sending = queueMessage(CHAT, draft("a"));
	await settled();
	callAt(0).answer(arrived("a"));
	await sending;
	for (const stop of stops) {
		stop();
	}

	expect(seen.length).toBeGreaterThan(1);
	expect(seen).not.toContain(false);
});

test("a refusal is told, with its reason at the message", async () => {
	const sending = queueMessage(CHAT, draft("a"));
	await settled();
	callAt(0).answer(Response.json({ error: "Not now." }, { status: 409 }));

	expect(await sending).toBe(true);
	expect(unsentMessages.get(CHAT)?.[0]?.problem).toBe("Not now.");
});

test("trying again keeps the place and the id", async () => {
	unsentMessages.sync(CHAT, [
		{ ...draft("a"), problem: "Not sent." },
		{ ...draft("b"), problem: "Not sent." },
	]);
	const sending = queueMessage(CHAT, draft("a"));
	expect(unsentMessages.get(CHAT)).toEqual([
		draft("a"),
		{ ...draft("b"), problem: "Not sent." },
	]);
	await settled();
	expect(callAt(0).body).toEqual({ body: "text a", clientId: "a" });
	callAt(0).answer(arrived("a"));
	await sending;
	expect(unsentMessages.get(CHAT)?.map((item) => item.clientId)).toEqual(["b"]);
});

test("a deleted conversation sends nothing more and keeps nothing", async () => {
	const first = queueMessage(CHAT, draft("a"));
	const second = queueMessage(CHAT, draft("b"));
	await settled();
	forgetSends(CHAT);
	callAt(0).answer(arrived("a"));
	await Promise.all([first, second]);

	expect(calls).toHaveLength(1);
	expect(sentMessages.get(CHAT)).toEqual([]);
	expect(unsentMessages.get(CHAT)).toEqual([]);
});

test("a sent message is kept until the server's list holds it", () => {
	sentMessages.sync(CHAT, [stored("a", 1), stored("b", 2)]);
	settleSent(CHAT, list([]));
	expect(sentMessages.get(CHAT)).toHaveLength(2);

	settleSent(CHAT, list([stored("a", 1)]));
	expect(sentMessages.get(CHAT)).toEqual([stored("b", 2)]);
});

test("a message whose answer got lost is not unsent once it is listed", () => {
	unsentMessages.sync(CHAT, [{ ...draft("a"), problem: "Not sent." }]);
	settleSent(CHAT, list([stored("a")]));
	expect(unsentMessages.get(CHAT)).toEqual([]);
});

test("nothing is written when nothing changed, so a page does not loop", () => {
	const sent = [stored("a", 1)];
	const unsent = [draft("b")];
	sentMessages.sync(CHAT, sent);
	unsentMessages.sync(CHAT, unsent);
	settleSent(CHAT, list([]));
	expect(sentMessages.get(CHAT)).toBe(sent);
	expect(unsentMessages.get(CHAT)).toBe(unsent);
});

test("a message that was just sent can be deleted", () => {
	sentMessages.sync(CHAT, [stored("a", 1), stored("b", 2)]);
	forgetSent(CHAT, "id-a");
	expect(sentMessages.get(CHAT)).toEqual([stored("b", 2)]);
});
