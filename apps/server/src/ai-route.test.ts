import { afterAll, expect, mock, test } from "bun:test";
import { Hono } from "hono";

let signedIn = false;
let quota = true;
let providerCalls = 0;
let reservations = 0;
mock.module("@updatenight/analytics", () => ({ trackServer: () => undefined }));
mock.module("@updatenight/api", () => ({ app: new Hono() }));
mock.module("@updatenight/api/quota", () => ({
	getUserTier: () => Promise.resolve("free"),
	getOrCreatePersonalOrg: () => Promise.resolve("personal-user"),
	checkAndConsumeQuota: () => {
		reservations++;
		return Promise.resolve(quota);
	},
}));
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
const actualAi = await import("ai");
mock.module("ai", () => ({
	...actualAi,
	streamText: (options: {
		maxOutputTokens: number;
		abortSignal: AbortSignal;
		onFinish: () => void;
	}) => {
		providerCalls++;
		expect(options.maxOutputTokens).toBe(800);
		expect(options.abortSignal).toBeInstanceOf(AbortSignal);
		return {
			toUIMessageStreamResponse: () => {
				options.onFinish();
				return new Response("stream");
			},
		};
	},
}));
// The provider key only switches chat on in these tests. The model call is
// a mock.
const PROVIDER_KEY = "GOOGLE_GENERATIVE_AI_API_KEY";
const previousProviderKey = process.env[PROVIDER_KEY];
process.env[PROVIDER_KEY] = "test-provider-key";
afterAll(() => {
	if (previousProviderKey === undefined) {
		delete process.env[PROVIDER_KEY];
	} else {
		process.env[PROVIDER_KEY] = previousProviderKey;
	}
});
const { default: server } = await import("./index");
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
	expect(reservations).toBe(0);
	quota = false;
	expect((await request(valid)).status).toBe(429);
	expect(providerCalls).toBe(0);
	quota = true;
	const response = await request(valid, {
		Cookie: "session=value",
		Origin: "https://frontend.example",
	});
	expect(response.status).toBe(200);
	expect(await response.text()).toBe("stream");
	expect(providerCalls).toBe(1);
});

test("AI chat trusts the public https API origin behind a TLS proxy, and nothing that only looks like it", async () => {
	signedIn = true;
	quota = true;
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
	quota = true;
	const reservedBefore = reservations;
	const callsBefore = providerCalls;
	delete process.env[PROVIDER_KEY];
	try {
		const response = await request(valid, {
			Cookie: "session=value",
			Origin: "https://frontend.example",
		});
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({
			error: "AI chat is not available on this server.",
			reason: "chat_unavailable",
		});
		// A foreign origin is still refused first.
		expect(
			(
				await request(valid, {
					Cookie: "session=value",
					Origin: "https://attacker.example",
				})
			).status
		).toBe(403);
		expect(reservations).toBe(reservedBefore);
		expect(providerCalls).toBe(callsBefore);
	} finally {
		process.env[PROVIDER_KEY] = "test-provider-key";
	}
	// With the key back the same request is served again.
	const served = await request(valid, {
		Cookie: "session=value",
		Origin: "https://frontend.example",
	});
	expect(served.status).toBe(200);
	expect(reservations).toBe(reservedBefore + 1);
});
