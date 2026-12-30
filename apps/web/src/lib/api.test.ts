import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import { fakeFetch } from "../testing/fake-fetch";
import { apiErrorText, isOfflineError } from "./api-error";
import { resetOnlineForTest } from "./offline/online";

const SERVER = "https://api.example.test";
// The client reads the API host on each call (src/lib/api-base.ts).
const serverEnv = savedEnv("NEXT_PUBLIC_SERVER_URL");
setEnv("NEXT_PUBLIC_SERVER_URL", SERVER);
const { apiDelete, apiGet, apiPatch, apiPost, apiPut } = await import("./api");
afterAll(() => serverEnv.restore());

const { answer, calls } = fakeFetch();
const realNavigator = globalThis.navigator;

function setBrowserOnline(onLine: boolean) {
	Object.defineProperty(globalThis, "navigator", {
		value: { onLine },
		configurable: true,
		writable: true,
	});
}

afterEach(() => {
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

	test("a refusal keeps the reason the API gave", async () => {
		answer(() =>
			Response.json({ error: "That handle is already taken." }, { status: 409 })
		);
		const taken = await apiPut("/api/profile", {}).catch((error) => error);
		expect(taken.status).toBe(409);
		expect(apiErrorText(taken)).toBe("That handle is already taken.");

		// A proxy in front of the API answers with a page, not with JSON.
		answer(() => new Response("<h1>Bad gateway</h1>", { status: 502 }));
		const down = await apiGet("/api/news").catch((error) => error);
		expect(down.status).toBe(502);
		expect(apiErrorText(down)).toBeNull();
	});

	test("changes send JSON with their method, and no body when there is none", async () => {
		answer(() => Response.json({ ok: true }));

		await apiPost("/api/library/saves", { entryId: "e1" });
		await apiPatch("/api/library/saves/s1", { collectionIds: [] });
		await apiPut("/api/profile", { name: "Ada" });
		await apiPost("/api/community/feed/p1/like");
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
