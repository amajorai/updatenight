import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { READING_KEEP_MS, VISIT_GAP_MS } from "@updatenight/types";

const apiGet = mock(
	(_path: string): Promise<unknown> => Promise.resolve({ place: null })
);
const apiPut = mock(
	(_path: string, _body?: unknown, _options?: unknown): Promise<unknown> =>
		Promise.resolve({ place: null })
);
mock.module("@/src/lib/api", () => ({ apiGet, apiPut }));

const {
	GUEST,
	guestPlace,
	keepGuestPlace,
	keepVisit,
	keptVisit,
	parseKept,
	READING_KEY,
} = await import("./place-store");
const { openPlace, placeSaver } = await import("./place-sync");
const { startVisit } = await import("./visit");

const stored = new Map<string, string>();
const g = globalThis as { window?: unknown };
const windowBefore = g.window;

const mark = (id: string) => ({ at: "2026-12-20T20:00:00.000Z", id });
const PLACE = { newest: mark("a"), stopped: mark("b") };
const OTHER = { newest: mark("c"), stopped: mark("d") };
const visitAt = (now: number) =>
	startVisit({ above: 0, base: PLACE, count: 5, now, reachable: true });

beforeEach(() => {
	stored.clear();
	apiGet.mockClear();
	apiPut.mockClear();
	g.window = {
		localStorage: {
			getItem: (key: string) => stored.get(key) ?? null,
			setItem: (key: string, value: string) => stored.set(key, value),
		},
	};
});

afterAll(() => {
	g.window = windowBefore;
});

describe("rule 8: the place in the browser", () => {
	test("a visitor's place stays here and asks the server for nothing", async () => {
		placeSaver(GUEST, "recent").keep(PLACE);
		expect(await openPlace(GUEST, "recent")).toEqual(PLACE);
		expect(await openPlace(GUEST, "following")).toBeNull();
		expect(apiGet).not.toHaveBeenCalled();
		expect(apiPut).not.toHaveBeenCalled();
	});

	test("is forgotten after the days it is kept", () => {
		const now = Date.now();
		const kept = (readAt: number) =>
			parseKept(
				JSON.stringify({ places: { recent: { ...PLACE, readAt } } }),
				now
			).places.recent;
		expect(kept(now - READING_KEEP_MS + 1000)).toBeDefined();
		expect(kept(now - READING_KEEP_MS)).toBeUndefined();
	});

	test("what something else wrote is no place", () => {
		for (const raw of [null, "", "{", "[]", '{"places":{"recent":{}}}']) {
			expect(parseKept(raw, 0)).toEqual({ places: {}, visits: {} });
		}
	});

	test("works without storage", () => {
		g.window = {};
		keepGuestPlace("recent", { ...PLACE, readAt: Date.now() });
		expect(guestPlace("recent")).toBeNull();
	});
});

describe("rule 8: signing in", () => {
	test("sends the place of the browser once; the later one wins", async () => {
		keepGuestPlace("recent", { ...PLACE, readAt: Date.now() - 5000 });
		apiPut.mockResolvedValueOnce({ place: OTHER });
		expect(await openPlace("petra", "recent")).toEqual(OTHER);
		const [path, body] = apiPut.mock.calls[0] ?? [];
		expect(path).toBe("/api/feed/reading");
		expect(body).toMatchObject({ ...PLACE, tab: "recent" });
		expect((body as { ago: number }).ago).toBeGreaterThanOrEqual(5000);

		await openPlace("petra", "recent");
		expect(apiPut).toHaveBeenCalledTimes(1);
		expect(apiGet).toHaveBeenCalledTimes(1);
	});

	test("keeps it for the next time when the account did not take it", async () => {
		keepGuestPlace("recent", { ...PLACE, readAt: Date.now() });
		apiPut.mockRejectedValueOnce(new Error("offline"));
		await expect(openPlace("petra", "recent")).rejects.toThrow("offline");
		expect(guestPlace("recent")).not.toBeNull();
	});
});

describe("the place on the account", () => {
	test("many rows are one request, sent as the reader leaves", () => {
		const saver = placeSaver("petra", "following");
		saver.keep(PLACE);
		saver.keep(OTHER);
		expect(apiPut).not.toHaveBeenCalled();
		saver.flush();
		saver.flush();
		expect(apiPut).toHaveBeenCalledTimes(1);
		const [, body, options] = apiPut.mock.calls[0] ?? [];
		expect(body).toMatchObject({ ...OTHER, tab: "following" });
		expect(options).toEqual({ outlivesPage: true });
	});

	test("one that did not arrive goes with the next", async () => {
		const saver = placeSaver("petra", "recent");
		apiPut.mockRejectedValueOnce(new Error("offline"));
		saver.keep(PLACE);
		saver.flush();
		await new Promise((resolve) => setTimeout(resolve, 0));
		saver.flush();
		expect(apiPut).toHaveBeenCalledTimes(2);
	});
});

describe("rule 4: the visit that goes on", () => {
	test("is there after a reload, for this reader and tab alone", () => {
		const visit = visitAt(Date.now());
		keepVisit("petra", "recent", visit);
		expect(keptVisit("petra", "recent")).toEqual(visit);
		expect(keptVisit("petra", "following")).toBeNull();
		expect(keptVisit(GUEST, "recent")).toBeNull();
	});

	test("is over after a while away", () => {
		keepVisit("petra", "recent", visitAt(Date.now() - VISIT_GAP_MS));
		expect(keptVisit("petra", "recent")).toBeNull();
		expect(stored.has(READING_KEY)).toBe(true);
	});
});
