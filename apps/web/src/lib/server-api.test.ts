import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { refusalInText, refusalOfError } from "./two-step/refusal.ts";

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

	it("names the request that timed out, without its query", async () => {
		const timeout = new DOMException("timed out", "TimeoutError");
		const stalledFetch = () => Promise.reject(timeout);
		// The headers came in time and the rest of the answer did not.
		const stalledBody = () =>
			Promise.resolve({ json: () => Promise.reject(timeout), ok: true });
		for (const stalled of [stalledFetch, stalledBody]) {
			globalThis.fetch = stalled as unknown as typeof fetch;
			const error = await serverFetch("/api/brands/x/news?q=secret").catch(
				(failure: unknown) => failure
			);
			const { cause, message, name } = error as Error;
			expect(cause).toBe(timeout);
			expect(name).toBe("TimeoutError");
			expect(message).toContain("GET /api/brands/x/news");
			expect(message).not.toContain("secret");
		}
	});

	it("leaves every other failure as it is", async () => {
		const refused = new TypeError("fetch failed");
		globalThis.fetch = (() =>
			Promise.reject(refused)) as unknown as typeof fetch;
		const error = await serverFetch("/api/brands/x").catch(
			(failure: unknown) => failure
		);
		expect(error).toBe(refused);
	});

	it("carries a second-step refusal in the text and the digest", async () => {
		const answer = {
			action: "PATCH /admin/users/1/role",
			code: "TWO_STEP_CONFIRM",
			methods: ["app", "recovery"],
		};
		globalThis.fetch = (() =>
			Promise.resolve(
				Response.json(answer, { status: 403 })
			)) as unknown as typeof fetch;
		const error = await serverFetch("/api/admin/users/1/role", {
			method: "PATCH",
		}).catch((failure: unknown) => failure);
		expect(error).toMatchObject({ status: 403 });
		expect(refusalOfError(error)).toMatchObject(answer);
		// Either one alone is enough: an action keeps only one of them.
		const { digest, message } = error as { digest: string; message: string };
		expect(refusalOfError({ digest })).toMatchObject(answer);
		expect(refusalInText(message)).toMatchObject(answer);
	});
});
