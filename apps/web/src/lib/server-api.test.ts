import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

mock.module("next/headers", () => ({
	headers: () => Promise.resolve(new Headers({ cookie: "session=abc" })),
}));

const { SERVER_READ_TIMEOUT_MS, serverFetch } = await import("./server-api.ts");

const realFetch = globalThis.fetch;
let seen: RequestInit | undefined;

beforeEach(() => {
	seen = undefined;
	globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) => {
		seen = init;
		return Promise.resolve(Response.json({ ok: true }));
	}) as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("serverFetch", () => {
	it("gives a read a time limit, so a stalled API cannot hold the page", async () => {
		await serverFetch("/api/entries/skill/x");
		expect(seen?.signal).toBeInstanceOf(AbortSignal);
		expect(seen?.signal?.aborted).toBe(false);
		expect(SERVER_READ_TIMEOUT_MS).toBeGreaterThan(0);
	});

	it("keeps the caller's own signal", async () => {
		const controller = new AbortController();
		await serverFetch("/api/entries/skill/x", { signal: controller.signal });
		expect(seen?.signal).toBe(controller.signal);
	});

	it("does not cut off a write", async () => {
		await serverFetch("/api/admin/scrape", { method: "POST" });
		expect(seen?.signal).toBeUndefined();
	});
});
