import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { capabilities } from "./capabilities.ts";

const KEYS = ["GOOGLE_GENERATIVE_AI_API_KEY", "POSTGRES_URL"] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
	for (const key of KEYS) {
		delete process.env[key];
	}
});

afterAll(() => {
	for (const key of KEYS) {
		if (original[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = original[key];
		}
	}
});

describe("GET /capabilities", () => {
	it("reports chat and semantic search as off without a provider key", async () => {
		const response = await capabilities.request("/");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			chat: false,
			semanticSearch: false,
		});
	});

	it("reports what is on, for anybody, and can be cached", async () => {
		process.env.GOOGLE_GENERATIVE_AI_API_KEY = "provider-key-value";
		const chatOnly = await capabilities.request("/");
		expect(await chatOnly.json()).toEqual({
			chat: true,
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
		expect(await response.json()).toEqual({ chat: true, semanticSearch: true });
	});

	it("answers with two booleans and never a key, a key name or a provider", async () => {
		process.env.GOOGLE_GENERATIVE_AI_API_KEY = "provider-key-value";
		process.env.POSTGRES_URL = "postgresql://user:secret@db.internal/app";
		const response = await capabilities.request("/");
		const text = await response.text();

		expect(Object.keys(JSON.parse(text)).sort()).toEqual([
			"chat",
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
