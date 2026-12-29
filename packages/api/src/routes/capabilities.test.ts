import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { readFile } from "node:fs/promises";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";

// Whether the vector store holds vectors. The real check asks Postgres.
const hasEntryVectors = mock(() => Promise.resolve(true));
mock.module("@updatenight/db", () => ({ hasEntryVectors }));

const { capabilities } = await import("./capabilities.ts");
const { resetSemanticSearchReady } = await import("../lib/search-mode.ts");

const KEYS = [
	"DISCORD_PRO_ENABLED",
	"GOOGLE_GENERATIVE_AI_API_KEY",
	"POSTGRES_URL",
] as const;
const original = savedEnv(...KEYS);

beforeEach(() => {
	for (const key of KEYS) {
		delete process.env[key];
	}
	hasEntryVectors.mockClear();
	hasEntryVectors.mockImplementation(() => Promise.resolve(true));
	resetSemanticSearchReady();
});

function configure() {
	process.env.GOOGLE_GENERATIVE_AI_API_KEY = "provider-key-value";
	process.env.POSTGRES_URL = "postgresql://user:secret@db.internal/app";
}

afterAll(original.restore);

describe("GET /capabilities", () => {
	it("reports chat and semantic search as off without a provider key", async () => {
		const response = await capabilities.request("/");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			chat: false,
			proDiscord: false,
			semanticSearch: false,
		});
		// Without a provider the vector store is not even asked.
		expect(hasEntryVectors).not.toHaveBeenCalled();
	});

	it("reports semantic search as off when the vector store holds no vectors", async () => {
		configure();
		hasEntryVectors.mockImplementation(() => Promise.resolve(false));
		const response = await capabilities.request("/");

		expect(response.status).toBe(200);
		// Search answers by keyword only, so that is what clients are told.
		expect(await response.json()).toEqual({
			chat: true,
			proDiscord: false,
			semanticSearch: false,
		});
	});

	it("reports semantic search as off when the vector store cannot be asked, and leaks nothing", async () => {
		configure();
		hasEntryVectors.mockImplementation(() =>
			Promise.reject(new Error("connect ECONNREFUSED db.internal:5432"))
		);
		const {
			result: { response, text },
		} = await withLoggedErrors(async () => {
			const answer = await capabilities.request("/");
			return { response: answer, text: await answer.text() };
		});

		expect(response.status).toBe(200);
		expect(JSON.parse(text)).toEqual({
			chat: true,
			proDiscord: false,
			semanticSearch: false,
		});
		expect(text).not.toContain("db.internal");
		expect(text).not.toContain("ECONNREFUSED");
	});

	it("asks the vector store once for many requests", async () => {
		configure();
		const responses = await Promise.all(
			Array.from({ length: 20 }, () => capabilities.request("/"))
		);
		await capabilities.request("/");

		for (const response of responses) {
			expect(await response.json()).toEqual({
				chat: true,
				proDiscord: false,
				semanticSearch: true,
			});
		}
		expect(hasEntryVectors).toHaveBeenCalledTimes(1);
	});

	it("reports what is on, for anybody, and can be cached", async () => {
		process.env.GOOGLE_GENERATIVE_AI_API_KEY = "provider-key-value";
		const chatOnly = await capabilities.request("/");
		expect(await chatOnly.json()).toEqual({
			chat: true,
			proDiscord: false,
			semanticSearch: false,
		});

		process.env.POSTGRES_URL = "postgresql://user:secret@db.internal/app";
		// No session, no origin, a foreign origin: the answer is the same.
		const response = await capabilities.request("/", {
			headers: { Origin: "https://somewhere-else.example" },
		});

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
		expect(response.headers.get("Set-Cookie")).toBeNull();
		expect(await response.json()).toEqual({
			chat: true,
			proDiscord: false,
			semanticSearch: true,
		});
	});

	it("answers with three booleans and never a key, a key name or a provider", async () => {
		process.env.GOOGLE_GENERATIVE_AI_API_KEY = "provider-key-value";
		process.env.POSTGRES_URL = "postgresql://user:secret@db.internal/app";
		const response = await capabilities.request("/");
		const text = await response.text();

		expect(Object.keys(JSON.parse(text)).sort()).toEqual([
			"chat",
			"proDiscord",
			"semanticSearch",
		]);
		for (const leak of [
			"provider-key-value",
			"GOOGLE",
			"google",
			"gemini",
			"POSTGRES",
			"secret",
			"db.internal",
		]) {
			expect(text).not.toContain(leak);
		}
	});

	it("treats a blank key as missing", async () => {
		process.env.GOOGLE_GENERATIVE_AI_API_KEY = "   ";
		process.env.POSTGRES_URL = "postgresql://user:secret@db.internal/app";
		const response = await capabilities.request("/");

		expect(await response.json()).toEqual({
			chat: false,
			proDiscord: false,
			semanticSearch: false,
		});
	});

	it("refuses to be written to", async () => {
		const response = await capabilities.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ chat: true }),
		});

		expect(response.status).toBe(404);
	});

	it("is mounted in front of the session lookup of the API", async () => {
		const source = await readFile(
			new URL("../index.ts", import.meta.url),
			"utf8"
		);
		const mounted = source.indexOf('app.route("/capabilities", capabilities)');
		const sessionLookup = source.indexOf("sessionMiddleware(c, next)");

		expect(mounted).toBeGreaterThan(-1);
		expect(sessionLookup).toBeGreaterThan(mounted);
	});
});
