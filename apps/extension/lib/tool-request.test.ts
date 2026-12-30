import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";

let token: string | null = "extension-token";
mock.module("./storage", () => ({ getToken: async () => token }));

const { guessKind, readToolRequestAnswer, sendToolRequest, toolRequestBody } = await import("./tool-request");

const originalFetch = globalThis.fetch;
const calls: { url: string; init: RequestInit }[] = [];
let answer: { status: number; body: unknown } | "offline" = { status: 201, body: { ok: true, id: "r1" } };

beforeEach(() => {
	token = "extension-token";
	calls.length = 0;
	globalThis.fetch = (async (url: string, init: RequestInit) => {
		calls.push({ url: String(url), init });
		if (answer === "offline") throw new TypeError("Failed to fetch");
		return new Response(JSON.stringify(answer.body), { status: answer.status });
	}) as typeof fetch;
});

afterAll(() => {
	globalThis.fetch = originalFetch;
});

const input = {
	url: "https://camoubrowser.com/",
	name: "  Camoucat  ",
	kind: "tool" as const,
	note: "",
	ogTitle: "Camoucat",
	ogDescription: "A browser",
	ogImage: "javascript:alert(1)",
};

describe("suggesting a tool", () => {
	it("trims the body to the API limits and drops unsafe images", () => {
		const body = toolRequestBody({ ...input, note: "x".repeat(1200), name: "n".repeat(100) });
		expect(body.name?.length).toBe(80);
		expect(body.note?.length).toBe(1000);
		expect(body.ogImage).toBeNull();
		expect(toolRequestBody(input)).toEqual({
			url: "https://camoubrowser.com/",
			kind: "tool",
			name: "Camoucat",
			ogTitle: "Camoucat",
			ogDescription: "A browser",
			ogImage: null,
		});
	});

	it("reads each answer of POST /api/tool-requests", () => {
		expect(readToolRequestAnswer(201, { ok: true })).toEqual({ status: "sent" });
		expect(readToolRequestAnswer(401, {})).toEqual({ status: "signed-out" });
		expect(
			readToolRequestAnswer(409, { reason: "listed", entry: { entryId: "e1", kind: "tool", name: "Camoucat", slug: "camoucat" } })
		).toEqual({ status: "listed", entry: { entryId: "e1", kind: "tool", name: "Camoucat", slug: "camoucat" } });
		expect(readToolRequestAnswer(409, { reason: "listed" })).toEqual({ status: "listed", entry: null });
		expect(readToolRequestAnswer(409, { reason: "requested", error: "Already waiting." })).toEqual({
			status: "requested",
			message: "Already waiting.",
		});
		expect(readToolRequestAnswer(429, {}).status).toBe("limited");
		expect(readToolRequestAnswer(400, {}).status).toBe("invalid");
		expect(readToolRequestAnswer(500, null)).toEqual({
			status: "failed",
			message: "Update Night did not take the request (500). Try again.",
		});
	});

	it("sends with the stored sign-in to the configured API", async () => {
		answer = { status: 201, body: { ok: true, id: "r1" } };
		expect(await sendToolRequest(input)).toEqual({ status: "sent" });
		expect(calls[0]?.url).toBe("https://api.updatenight.com/api/tool-requests");
		expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe("Bearer extension-token");
		// The popup can close while the suggestion is on its way.
		expect(calls[0]?.init.keepalive).toBe(true);
	});

	it("does not send when signed out, and says when offline", async () => {
		token = null;
		expect(await sendToolRequest(input)).toEqual({ status: "signed-out" });
		expect(calls).toHaveLength(0);
		token = "extension-token";
		answer = "offline";
		expect(await sendToolRequest(input)).toEqual({ status: "offline" });
	});

	it("guesses the kind from the address", () => {
		expect(guessKind("https://github.com/acme/postgres-mcp")).toBe("mcp");
		expect(guessKind("https://example.com/model-context-protocol")).toBe("mcp");
		expect(guessKind("https://github.com/acme/agent-skills")).toBe("skill");
		expect(guessKind("https://camoubrowser.com/")).toBe("tool");
	});
});
