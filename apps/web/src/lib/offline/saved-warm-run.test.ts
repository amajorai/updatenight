import {
	afterEach,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import type { WarmItem, WorkerMessage } from "./messages";

const apiGet = mock(
	(_path: string): Promise<unknown> => Promise.resolve([] as unknown[])
);
const sendToWorker = mock(
	(_message: WorkerMessage, _timeoutMs?: number): Promise<unknown> =>
		Promise.resolve({ ok: true })
);
mock.module("../api", () => ({ apiGet }));
mock.module("./messages", () => ({
	sendToWorker,
	// online.ts, which saved-warm reads the connection from, listens with it.
	subscribeWorkerEvents: () => () => undefined,
}));

const { forgetSavedWarm, warmSavedItems, warmSavedItemsWhenIdle } =
	await import("./saved-warm");

const ORIGIN = "https://app.example.test";
const NOW = new Date("2026-11-30T00:00:00.000Z");
const LAST_WARM_KEY = "un-saved-warm-at";
/** A run with no saved entries still asks for the Saved page and the two lists. */
const SAVED_PAGE_AND_LISTS = 3;
const g = globalThis as { localStorage?: unknown; window?: unknown };
const realNavigator = globalThis.navigator;
const previousServerUrl = process.env.NEXT_PUBLIC_SERVER_URL;

function setNavigator(value: unknown) {
	Object.defineProperty(globalThis, "navigator", {
		value,
		configurable: true,
		writable: true,
	});
}

function memoryStorage() {
	const values = new Map<string, string>();
	g.localStorage = {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => values.set(key, value),
		removeItem: (key: string) => values.delete(key),
	};
	return values;
}

function sentItems(): WarmItem[] {
	const message = sendToWorker.mock.calls.at(-1)?.[0];
	return message?.type === "un:warm" ? message.items : [];
}

beforeEach(() => {
	apiGet.mockClear();
	sendToWorker.mockClear();
	setSystemTime(NOW);
	process.env.NEXT_PUBLIC_SERVER_URL = "https://api.example.test/v1";
	g.window = { location: { origin: ORIGIN } };
	setNavigator({ onLine: true });
});

afterEach(() => {
	setSystemTime();
	g.window = undefined;
	g.localStorage = undefined;
	setNavigator(realNavigator);
	if (previousServerUrl === undefined) {
		delete process.env.NEXT_PUBLIC_SERVER_URL;
	} else {
		process.env.NEXT_PUBLIC_SERVER_URL = previousServerUrl;
	}
});

describe("saved warm-up run", () => {
	test("does nothing on the server", async () => {
		g.window = undefined;
		expect(await warmSavedItems()).toBe(0);
		expect(apiGet).not.toHaveBeenCalled();
	});

	test("asks the worker for the saved pages and notes the time", async () => {
		const storage = memoryStorage();
		apiGet.mockResolvedValueOnce([
			{ entryId: { kind: "tool", slug: "cursor" } },
			{ entryId: null },
			{ entryId: { kind: "skill", slug: "pdf" } },
		]);

		expect(await warmSavedItems()).toBe(5);

		expect(apiGet).toHaveBeenCalledWith("/api/library");
		expect(sentItems()).toEqual([
			{ kind: "page", url: `${ORIGIN}/library` },
			{ kind: "data", url: `${ORIGIN}/api/library` },
			{ kind: "data", url: `${ORIGIN}/api/library/collections` },
			{ kind: "saved", url: `${ORIGIN}/tools/cursor` },
			{ kind: "saved", url: `${ORIGIN}/skills/pdf` },
		]);
		expect(storage.get(LAST_WARM_KEY)).toBe(String(NOW.getTime()));
	});

	test("without a usable API address only the Saved page and entries are asked for", async () => {
		memoryStorage();
		// An opaque origin (a file:// page) has no address for the API.
		g.window = { location: { origin: "null" } };
		apiGet.mockResolvedValueOnce([
			{ entryId: { kind: "mcp", slug: "github" } },
		]);

		expect(await warmSavedItems()).toBe(2);
		expect(sentItems().map((item) => item.kind)).toEqual(["page", "saved"]);
	});

	test("runs at most once per 6 hours unless a save forces it", async () => {
		const storage = memoryStorage();
		storage.set(LAST_WARM_KEY, String(NOW.getTime() - 60_000));

		expect(await warmSavedItems()).toBe(0);
		expect(apiGet).not.toHaveBeenCalled();

		expect(await warmSavedItems(true)).toBe(SAVED_PAGE_AND_LISTS);
		expect(apiGet).toHaveBeenCalledTimes(1);
	});

	test("a stored time that is not a number does not block it", async () => {
		const storage = memoryStorage();
		storage.set(LAST_WARM_KEY, "garbage");

		expect(await warmSavedItems()).toBe(SAVED_PAGE_AND_LISTS);
	});

	test("not on data saver and not offline", async () => {
		memoryStorage();
		setNavigator({ onLine: true, connection: { saveData: true } });
		expect(await warmSavedItems(true)).toBe(0);

		setNavigator({ onLine: false });
		expect(await warmSavedItems(true)).toBe(0);
		expect(apiGet).not.toHaveBeenCalled();
	});

	test("a failed list read gives 0 and keeps the old time, so the next load tries again", async () => {
		const storage = memoryStorage();
		apiGet.mockRejectedValueOnce(new Error("API error 401"));

		expect(await warmSavedItems()).toBe(0);
		expect(storage.has(LAST_WARM_KEY)).toBe(false);
		expect(sendToWorker).not.toHaveBeenCalled();
	});

	test("works without browser storage", async () => {
		g.localStorage = undefined;
		expect(await warmSavedItems()).toBe(SAVED_PAGE_AND_LISTS);
		expect(sendToWorker).toHaveBeenCalledTimes(1);
		expect(() => forgetSavedWarm()).not.toThrow();
	});

	test("a second call while one runs does not start another", async () => {
		memoryStorage();
		let release: (value: unknown) => void = () => undefined;
		apiGet.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					release = resolve;
				})
		);

		const first = warmSavedItems(true);
		expect(await warmSavedItems(true)).toBe(0);
		release([]);
		expect(await first).toBe(SAVED_PAGE_AND_LISTS);
		expect(apiGet).toHaveBeenCalledTimes(1);
	});

	test("forgetting the last run lets the next one start at once", async () => {
		const storage = memoryStorage();
		storage.set(LAST_WARM_KEY, String(NOW.getTime()));
		forgetSavedWarm();
		expect(storage.has(LAST_WARM_KEY)).toBe(false);
		expect(await warmSavedItems()).toBe(SAVED_PAGE_AND_LISTS);
	});
});

describe("saved warm-up when idle", () => {
	function fakeTimers(withIdle: boolean) {
		const timers: { delay: number; run: () => void }[] = [];
		const cleared: number[] = [];
		const idle: (() => void)[] = [];
		g.window = {
			location: { origin: ORIGIN },
			setTimeout: (run: () => void, delay: number) => {
				timers.push({ delay, run });
				return timers.length;
			},
			clearTimeout: (id: number) => cleared.push(id),
			...(withIdle
				? { requestIdleCallback: (run: () => void) => idle.push(run) }
				: {}),
		};
		return { cleared, idle, timers };
	}

	test("waits longer on a page load than after a save, and can be cancelled", () => {
		const { cleared, timers } = fakeTimers(false);
		const cancel = warmSavedItemsWhenIdle();
		warmSavedItemsWhenIdle(true);

		expect(timers.map((timer) => timer.delay)).toEqual([3000, 1500]);
		cancel();
		expect(cleared).toEqual([1]);
	});

	test("hands the run to the idle callback when the browser has one", () => {
		memoryStorage();
		const { idle, timers } = fakeTimers(true);
		warmSavedItemsWhenIdle(true);
		timers[0]?.run();

		expect(idle).toHaveLength(1);
		expect(apiGet).not.toHaveBeenCalled();
		idle[0]?.();
		expect(apiGet).toHaveBeenCalledTimes(1);
	});

	test("runs at once after the delay without an idle callback, and not at all on the server", () => {
		memoryStorage();
		const { timers } = fakeTimers(false);
		warmSavedItemsWhenIdle(true);
		timers[0]?.run();
		expect(apiGet).toHaveBeenCalledTimes(1);

		g.window = undefined;
		const cancel = warmSavedItemsWhenIdle();
		expect(() => cancel()).not.toThrow();
	});
});
