import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { isOfflineError } from "./api-error";
import { resetOnlineForTest } from "./offline/online";

const SERVER = "https://api.example.test";
const previousServerUrl = process.env.NEXT_PUBLIC_SERVER_URL;
process.env.NEXT_PUBLIC_SERVER_URL = SERVER;
const { apiDelete, apiGet, apiPatch, apiPost, apiPut } = await import("./api");
if (previousServerUrl === undefined) {
	delete process.env.NEXT_PUBLIC_SERVER_URL;
} else {
	process.env.NEXT_PUBLIC_SERVER_URL = previousServerUrl;
}

const realFetch = globalThis.fetch;
const realNavigator = globalThis.navigator;

interface Call {
	init: RequestInit | undefined;
	url: string;
}

let calls: Call[] = [];

function answer(respond: () => Response | Promise<Response>) {
	const fake = mock((input: string | URL | Request, init?: RequestInit) => {
		calls.push({ url: String(input), init });
		return Promise.resolve().then(respond);
	});
	globalThis.fetch = fake as unknown as typeof fetch;
	return fake;
}

function setBrowserOnline(onLine: boolean) {
	Object.defineProperty(globalThis, "navigator", {
		value: { onLine },
		configurable: true,
		writable: true,
	});
}

beforeEach(() => {
	calls = [];
});

afterEach(() => {
	globalThis.fetch = realFetch;
	Object.defineProperty(globalThis, "navigator", {
		value: realNavigator,
		configurable: true,
		writable: true,
	});
	resetOnlineForTest();
});

describe("browser API client", () => {
	test("a GET goes to the API host with the session cookie and returns the JSON", async () => {
		answer(() => Response.json({ items: [1, 2] }));

		expect(await apiGet<{ items: number[] }>("/api/news")).toEqual({
			items: [1, 2],
		});
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(`${SERVER}/api/news`);
		expect(calls[0]?.init?.credentials).toBe("include");
	});

	test("changes send JSON with their method, and no body when there is none", async () => {
		answer(() => Response.json({ ok: true }));

		await apiPost("/api/library/saves", { entryId: "e1" });
		await apiPatch("/api/library/saves/s1", { collectionIds: [] });
		await apiPut("/api/profile", { name: "Ada" });
		await apiPost("/api/billing/project-pack/checkout");
		await apiDelete("/api/library/saves/s1");

		expect(calls.map((call) => call.init?.method)).toEqual([
			"POST",
			"PATCH",
			"PUT",
			"POST",
			"DELETE",
		]);
		expect(calls[0]?.init?.body).toBe(JSON.stringify({ entryId: "e1" }));
		expect(calls[1]?.init?.body).toBe(JSON.stringify({ collectionIds: [] }));
		expect(calls[2]?.init?.body).toBe(JSON.stringify({ name: "Ada" }));
		expect(calls[3]?.init?.body).toBeUndefined();
		expect(calls[4]?.init?.body).toBeUndefined();
		expect(new Headers(calls[0]?.init?.headers).get("content-type")).toBe(
			"application/json"
		);
		for (const call of calls) {
			expect(call.init?.credentials).toBe("include");
		}
	});

	test("an answer that is not ok throws with the status and the path", async () => {
		answer(() => new Response("nope", { status: 402 }));

		await expect(apiPost("/api/library/saves", {})).rejects.toThrow(
			"API error 402: /api/library/saves"
		);
	});

	test("a change is not even tried while the browser says it is offline", async () => {
		const fake = answer(() => Response.json({ ok: true }));
		setBrowserOnline(false);

		for (const send of [
			() => apiPost("/api/library/saves", {}),
			() => apiPatch("/api/library/saves/s1", {}),
			() => apiPut("/api/profile", {}),
			() => apiDelete("/api/library/saves/s1"),
		]) {
			const error = await send().catch((caught: unknown) => caught);
			expect(isOfflineError(error)).toBe(true);
		}
		expect(fake).not.toHaveBeenCalled();
	});

	test("a GET still goes out offline, the worker may answer it from its copy", async () => {
		answer(() => Response.json({ cached: true }));
		setBrowserOnline(false);

		expect(await apiGet("/api/news")).toEqual({ cached: true });
	});

	test("a network failure while offline becomes an offline error", async () => {
		answer(() => {
			throw new TypeError("Failed to fetch");
		});
		setBrowserOnline(false);

		const error = await apiGet("/api/news").catch((caught: unknown) => caught);
		expect(isOfflineError(error)).toBe(true);
	});

	test("a network failure while online is passed on as it is", async () => {
		answer(() => {
			throw new TypeError("Failed to fetch");
		});
		setBrowserOnline(true);

		const error = await apiPost("/api/library/saves", {}).catch(
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(TypeError);
		expect(isOfflineError(error)).toBe(false);
	});
});
