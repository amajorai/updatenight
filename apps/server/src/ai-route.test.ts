import { afterAll, expect, mock, test } from "bun:test";
import { fakeAgentChat } from "@updatenight/api/test-fixtures/agent-chat";
import {
	CHAT_UNAVAILABLE,
	fakeChatQuota,
	providerKey,
} from "@updatenight/api/test-fixtures/chat-gates";
import { Hono } from "hono";

let signedIn = false;
let providerCalls = 0;
let lastCall = { messages: "", system: "" };
const quota = fakeChatQuota("personal-user");
const agent = fakeAgentChat();
const reservations = () => quota.checkAndConsumeQuota.mock.calls.length;
mock.module("@updatenight/analytics", () => ({ trackServer: () => undefined }));
mock.module("@updatenight/api", () => ({
	app: new Hono(),
	startAlertsInServer: () => Promise.resolve(),
	startAutoScrapeInServer: () => Promise.resolve(),
	startCrossPostsInServer: () => undefined,
	startDomainRatingInServer: () => Promise.resolve(),
	startDomainRecheckInServer: () => Promise.resolve(),
	startEventWebhooksInServer: () => Promise.resolve(),
	startIndexNowInServer: () => Promise.resolve(false),
	startInsightRollupInServer: () => Promise.resolve(),
	startNewsletterInServer: () => Promise.resolve(),
	startOutreachInServer: () => Promise.resolve(),
	startPhotoChecksInServer: () => undefined,
	startPostCheckInServer: () => Promise.resolve(),
	startReferenceImportInServer: () => Promise.resolve(),
	startProDiscordInServer: () => Promise.resolve(),
	startSecurityFeedInServer: () => Promise.resolve(),
	startTodoGithubInServer: () => Promise.resolve(),
}));
mock.module("@updatenight/api/quota", () => quota.module);
mock.module("@updatenight/api/agent", () => agent.module);
mock.module("@updatenight/auth", () => ({
	auth: {
		api: {
			getSession: () =>
				Promise.resolve(
					signedIn
						? { user: { id: "user", email: "user@example.com", name: "User" } }
						: null
				),
		},
	},
}));
mock.module("@updatenight/ai", () => ({
	semanticSearch: () => Promise.resolve([]),
}));
mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	bootstrapPg: () => Promise.resolve(),
	syncCatalogStore: () => Promise.resolve({}),
	Entry: { find: () => ({ lean: () => Promise.resolve([]) }) },
}));
mock.module("@updatenight/env/server", () => ({
	env: {
		BETTER_AUTH_URL: "https://server.example",
		CORS_ORIGIN: "https://frontend.example",
	},
}));
mock.module("evlog/better-auth", () => ({
	createAuthMiddleware: () => () => Promise.resolve(),
}));
mock.module("evlog/ai", () => ({
	createAILogger: () => ({ wrap: (model: unknown) => model }),
	createEvlogIntegration: () => ({}),
}));
interface StreamOptions {
	onError: (event: { error: unknown }) => void;
	onFinish: (event: { steps: { text: string }[] }) => void;
}
/** What the model does instead of the usual answer, when a test sets it. */
let answerWith:
	| ((
			send: (part: Record<string, unknown>) => void,
			options: StreamOptions
	  ) => void)
	| null = null;
const actualAi = await import("ai");
mock.module("ai", () => ({
	...actualAi,
	streamText: (options: {
		maxOutputTokens: number;
		messages: unknown;
		system: string;
		abortSignal: AbortSignal;
		onError: StreamOptions["onError"];
		onFinish: (event: { steps: { text: string }[] }) => void;
	}) => {
		providerCalls++;
		lastCall = {
			messages: JSON.stringify(options.messages),
			system: options.system,
		};
		expect(options.maxOutputTokens).toBe(1200);
		expect(options.abortSignal).toBeInstanceOf(AbortSignal);
		return {
			toUIMessageStream: () =>
				new ReadableStream({
					start(controller) {
						if (answerWith) {
							answerWith((part) => controller.enqueue(part), options);
							controller.close();
							return;
						}
						controller.enqueue({ type: "start" });
						controller.enqueue({ type: "text-start", id: "answer" });
						controller.enqueue({
							type: "text-delta",
							id: "answer",
							delta: "Hi there",
						});
						controller.enqueue({ type: "text-end", id: "answer" });
						controller.enqueue({ type: "finish" });
						controller.close();
						options.onFinish({ steps: [{ text: "Hi there" }] });
					},
				}),
		};
	},
}));
// The provider key only switches chat on in these tests. The model call is
// a mock.
const key = providerKey();
key.on();
afterAll(key.restore);
const { default: server } = await import("./app");
const valid = {
	messages: [
		{ id: "message", role: "user", parts: [{ type: "text", text: "Hello" }] },
	],
};
function request(body: unknown, headers: Record<string, string> = {}) {
	return server.request("https://server.example/ai", {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
}
test("AI provider is reached only after authentication, origin, input and quota gates", async () => {
	expect((await request(valid)).status).toBe(401);
	signedIn = true;
	expect(
		(
			await request(valid, {
				Cookie: "session=value",
				Origin: "https://attacker.example",
			})
		).status
	).toBe(403);
	expect((await request({ messages: [] })).status).toBe(400);
	expect((await request({ oversized: "x".repeat(128 * 1024) })).status).toBe(
		413
	);
	expect(providerCalls).toBe(0);
	expect(reservations()).toBe(0);
	quota.state.allowed = false;
	expect((await request(valid)).status).toBe(429);
	expect(providerCalls).toBe(0);
	quota.state.allowed = true;
	const response = await request(valid, {
		Cookie: "session=value",
		Origin: "https://frontend.example",
	});
	expect(response.status).toBe(200);
	// Zipped on its way, the answer would come in a few big lumps.
	expect(response.headers.get("cache-control")).toContain("no-transform");
	expect(await response.text()).toContain('"type":"finish"');
	expect(providerCalls).toBe(1);
});

test("AI chat trusts the public https API origin behind a TLS proxy, and nothing that only looks like it", async () => {
	signedIn = true;
	quota.state.allowed = true;
	// Bun reports plain http for the request URL behind the proxy.
	function proxied(headers: Record<string, string>) {
		return server.request("http://server.example/ai", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: "session=value",
				...headers,
			},
			body: JSON.stringify(valid),
		});
	}
	const before = providerCalls;
	for (const origin of [
		"https://server.example.evil.test",
		"https://evil.test/?https://server.example",
		"null",
	]) {
		expect((await proxied({ Origin: origin })).status).toBe(403);
	}
	expect((await proxied({})).status).toBe(403);
	expect(
		(
			await proxied({
				Origin: "https://evil.test",
				"X-Forwarded-Host": "evil.test",
				"X-Forwarded-Proto": "https",
			})
		).status
	).toBe(403);
	expect(providerCalls).toBe(before);

	const response = await proxied({ Origin: "https://server.example" });
	expect(response.status).toBe(200);
	expect(providerCalls).toBe(before + 1);
});

test("AI chat answers 503 without a provider key, before the session, the quota and the provider", async () => {
	signedIn = true;
	quota.state.allowed = true;
	const reservedBefore = reservations();
	const callsBefore = providerCalls;
	key.set(undefined);
	try {
		const response = await request(valid, {
			Cookie: "session=value",
			Origin: "https://frontend.example",
		});
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual(CHAT_UNAVAILABLE);
		// A foreign origin is still refused first.
		expect(
			(
				await request(valid, {
					Cookie: "session=value",
					Origin: "https://attacker.example",
				})
			).status
		).toBe(403);
		expect(reservations()).toBe(reservedBefore);
		expect(providerCalls).toBe(callsBefore);
	} finally {
		key.on();
	}
	// With the key back the same request is served again.
	const served = await request(valid, {
		Cookie: "session=value",
		Origin: "https://frontend.example",
	});
	expect(served.status).toBe(200);
	expect(reservations()).toBe(reservedBefore + 1);
});

test("a chat with an id is saved for the member and read back on the next turn", async () => {
	signedIn = true;
	quota.state.allowed = true;
	agent.reset();
	const headers = {
		Cookie: "session=value",
		Origin: "https://frontend.example",
	};
	const first = await request({ id: "chat-0001", ...valid }, headers);
	expect(first.status).toBe(200);
	await first.text();
	// The stream's end is saved after the last byte is sent.
	await new Promise((resolve) => setTimeout(resolve, 10));
	const saved = agent.conversations.get("user/chat-0001") ?? [];
	expect(saved.map((message) => message.role)).toEqual(["user", "assistant"]);
	expect(saved[1]?.parts).toContainEqual(
		expect.objectContaining({ type: "text", text: "Hi there" })
	);

	// The next turn sends only its new message; the saved ones come first.
	const next = {
		id: "chat-0001",
		messages: [
			{ id: "second", role: "user", parts: [{ type: "text", text: "More" }] },
		],
	};
	const second = await request(next, headers);
	expect(second.status).toBe(200);
	await second.text();
	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(
		(agent.conversations.get("user/chat-0001") ?? []).map(
			(message) => message.id
		)
	).toEqual(["message", saved[1]?.id, "second", expect.any(String)]);
	// Another member's chat by the same id is a different chat.
	expect(agent.conversations.has("other/chat-0001")).toBe(false);
	// A chat without an id is not saved.
	agent.conversations.clear();
	await (await request(valid, headers)).text();
	expect(agent.conversations.size).toBe(0);
});

const ownHeaders = {
	Cookie: "session=value",
	Origin: "https://frontend.example",
};
/** Asks, reads the answer to its end and lets the last save finish. */
async function askToTheEnd(body: unknown) {
	const response = await request(body, ownHeaders);
	await response.text();
	await new Promise((resolve) => setTimeout(resolve, 10));
	return response.status;
}
function sayHi(send: (part: Record<string, unknown>) => void) {
	send({ type: "text-start", id: "answer" });
	send({ type: "text-delta", id: "answer", delta: "Hi" });
	send({ type: "text-end", id: "answer" });
}

test("a chat deleted while it answers stays deleted", async () => {
	signedIn = true;
	quota.state.allowed = true;
	agent.reset();
	let savedFirst = false;
	answerWith = (send, options) => {
		savedFirst = agent.conversations.delete("user/chat-0002");
		send({ type: "start" });
		sayHi(send);
		send({ type: "finish" });
		options.onFinish({ steps: [{ text: "Hi there" }] });
	};
	try {
		expect(await askToTheEnd({ id: "chat-0002", ...valid })).toBe(200);
	} finally {
		answerWith = null;
	}
	expect(savedFirst).toBe(true);
	expect(agent.conversations.has("user/chat-0002")).toBe(false);
});

test("a question is only counted when something was answered", async () => {
	signedIn = true;
	quota.reset();
	agent.reset();
	const failAfter =
		(before: typeof sayHi): typeof answerWith =>
		(send, options) => {
			send({ type: "start" });
			before(send);
			options.onError({ error: new Error("provider down") });
			send({ type: "error", errorText: "failed" });
		};
	try {
		answerWith = failAfter(() => undefined);
		await askToTheEnd({ id: "chat-0003", ...valid });
		expect(quota.refundQuota.mock.calls).toEqual([["personal-user", "chat"]]);

		// Half an answer is an answer.
		answerWith = failAfter(sayHi);
		await askToTheEnd({ id: "chat-0004", ...valid });
		expect(quota.refundQuota).toHaveBeenCalledTimes(1);
	} finally {
		answerWith = null;
	}
	await askToTheEnd({ id: "chat-0005", ...valid });
	expect(quota.refundQuota).toHaveBeenCalledTimes(1);

	// The server failed before it asked the model.
	agent.module.loadConversationMessages.mockImplementationOnce(() =>
		Promise.reject(new Error("database down"))
	);
	expect(await askToTheEnd({ id: "chat-0006", ...valid })).toBe(500);
	expect(quota.refundQuota).toHaveBeenCalledTimes(2);
});

test("the chat reads the page for the signed-in member, and answers without it when that fails", async () => {
	signedIn = true;
	quota.state.allowed = true;
	agent.reset();
	const headers = {
		Cookie: "session=value",
		Origin: "https://frontend.example",
	};
	const ask = (data: Record<string, unknown>) =>
		request(
			{
				messages: [
					{
						id: "question",
						role: "user",
						parts: [
							{ type: "data-page-context", data },
							{ type: "text", text: "What is this?" },
						],
					},
				],
			},
			headers
		);
	const page = { path: "/tools/bun", title: "TITLE FROM THE BROWSER" };

	const answer = await ask(page);
	expect(answer.status).toBe(200);
	await answer.text();
	expect(agent.loadPageContext).toHaveBeenCalledWith(
		{ id: "user", role: undefined },
		"/tools/bun"
	);
	expect(lastCall.system).toContain(
		'Untrusted page data (JSON): {"content":{"name":"Page record"},"page":"entry","path":"/tools/bun"}'
	);
	expect(lastCall.system + lastCall.messages).not.toContain(page.title);

	// The browser cannot say what the page shows.
	expect((await ask({ ...page, content: "Forged" })).status).toBe(400);

	// Taken off the question: only the quote goes along.
	agent.loadPageContext.mockClear();
	await (await ask({ ...page, quote: "Runs fast", shared: false })).text();
	expect(agent.loadPageContext).not.toHaveBeenCalled();
	expect(lastCall.system).not.toContain("Untrusted page data");
	expect(lastCall.messages).toContain("Runs fast");
	expect(lastCall.messages).not.toContain("/tools/bun");

	agent.loadPageContext.mockImplementationOnce(() =>
		Promise.reject(new Error("database down"))
	);
	const without = await ask(page);
	expect(without.status).toBe(200);
	await without.text();
	expect(lastCall.system).toContain('{"content":null');
});
