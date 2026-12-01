import { afterEach, describe, expect, test } from "bun:test";
import {
	connectionMessage,
	dispatchOnlineForTest,
	getOnline,
	INITIAL_ONLINE_STATE,
	isOfflineNow,
	isOnlineState,
	NEEDS_CONNECTION,
	type OnlineEvent,
	type OnlineState,
	reduceOnline,
	resetOnlineForTest,
	SIGN_OUT_FAILED_NOTICE,
	SIGN_OUT_OFFLINE_NOTICE,
	signOutFailedMessage,
	startOnlineWatch,
	subscribeOnline,
	workerSaysRequestsFail,
} from "./online";

function run(events: OnlineEvent[], start: OnlineState = INITIAL_ONLINE_STATE) {
	return events.reduce(reduceOnline, start);
}

describe("online state", () => {
	test("starts online", () => {
		expect(isOnlineState(INITIAL_ONLINE_STATE)).toBe(true);
	});

	test("the browser going offline and online again", () => {
		const offline = run([{ type: "browser", online: false }]);
		expect(isOnlineState(offline)).toBe(false);
		expect(
			isOnlineState(run([{ type: "browser", online: true }], offline))
		).toBe(true);
	});

	test("failed requests mean offline even when the browser says online", () => {
		const failing = run([{ type: "requests", ok: false }]);
		expect(failing).toEqual({ browserOnline: true, requestsOk: false });
		expect(isOnlineState(failing)).toBe(false);
	});

	test("a request that works ends the offline state the worker reported", () => {
		const state = run([
			{ type: "requests", ok: false },
			{ type: "requests", ok: true },
		]);
		expect(state).toEqual({ browserOnline: true, requestsOk: true });
	});

	test("an answer the worker saw does not override the browser saying offline", () => {
		// It may have come from the browser's HTTP cache.
		const state = run([
			{ type: "browser", online: false },
			{ type: "requests", ok: true },
		]);
		expect(state).toEqual({ browserOnline: false, requestsOk: true });
		expect(isOnlineState(state)).toBe(false);
	});

	test("a real request of the page that worked ends every offline state", () => {
		const state = run([
			{ type: "browser", online: false },
			{ type: "requests", ok: false },
			{ type: "probe" },
		]);
		expect(state).toEqual({ browserOnline: true, requestsOk: true });
	});

	test("the worker's status answer is read strictly", () => {
		expect(workerSaysRequestsFail({ networkOk: false })).toBe(true);
		for (const result of [
			{ networkOk: true },
			{},
			null,
			undefined,
			"false",
			{ networkOk: 0 },
		]) {
			expect(workerSaysRequestsFail(result)).toBe(false);
		}
	});

	test("a new connection is trusted until a request fails on it", () => {
		const state = run([
			{ type: "requests", ok: false },
			{ type: "browser", online: false },
			{ type: "browser", online: true },
		]);
		expect(isOnlineState(state)).toBe(true);
	});
});

describe("online store", () => {
	afterEach(() => {
		resetOnlineForTest();
	});

	test("tells its listeners only when the answer changes", () => {
		let calls = 0;
		const stop = subscribeOnline(() => {
			calls += 1;
		});
		dispatchOnlineForTest({ type: "requests", ok: true });
		expect(calls).toBe(0);
		dispatchOnlineForTest({ type: "requests", ok: false });
		dispatchOnlineForTest({ type: "requests", ok: false });
		expect(calls).toBe(1);
		expect(getOnline()).toBe(false);
		dispatchOnlineForTest({ type: "requests", ok: true });
		expect(calls).toBe(2);
		stop();
		dispatchOnlineForTest({ type: "requests", ok: false });
		expect(calls).toBe(2);
	});

	test("the message of a failed action names the connection when that is the reason", () => {
		expect(connectionMessage("Checkout could not start.")).toBe(
			"Checkout could not start."
		);
		dispatchOnlineForTest({ type: "requests", ok: false });
		expect(isOfflineNow()).toBe(true);
		expect(connectionMessage("Checkout could not start.")).toBe(
			NEEDS_CONNECTION
		);
	});

	test("a failed sign-out says that the visitor is still signed in", () => {
		expect(signOutFailedMessage()).toBe(SIGN_OUT_FAILED_NOTICE);
		dispatchOnlineForTest({ type: "requests", ok: false });
		expect(signOutFailedMessage()).toBe(SIGN_OUT_OFFLINE_NOTICE);
		for (const notice of [SIGN_OUT_FAILED_NOTICE, SIGN_OUT_OFFLINE_NOTICE]) {
			expect(notice).toContain("still signed in");
		}
		expect(SIGN_OUT_OFFLINE_NOTICE).toContain("deleted");
	});
});

describe("online watch in the browser", () => {
	const realFetch = globalThis.fetch;
	const realNavigator = globalThis.navigator;
	const g = globalThis as { window?: unknown };

	function setNavigator(value: unknown) {
		Object.defineProperty(globalThis, "navigator", {
			value,
			configurable: true,
			writable: true,
		});
	}

	/** A window with its own event listeners and a manual interval. */
	function fakeWindow() {
		const handlers = new Map<string, () => void>();
		const state = {
			handlers,
			tick: undefined as (() => void) | undefined,
			cleared: false,
		};
		g.window = {
			addEventListener: (type: string, handler: () => void) =>
				handlers.set(type, handler),
			removeEventListener: (type: string) => handlers.delete(type),
			setInterval: (run: () => void) => {
				state.tick = run;
				return 1;
			},
			clearInterval: () => {
				state.cleared = true;
			},
		};
		return state;
	}

	function probeAnswers(respond: () => Response) {
		const probes: { url: string; init?: RequestInit }[] = [];
		let markProbed: () => void = () => undefined;
		const probed = new Promise<void>((resolve) => {
			markProbed = resolve;
		});
		globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
			probes.push({ url: String(input), init });
			markProbed();
			return Promise.resolve().then(respond);
		}) as typeof fetch;
		return { probed, probes };
	}

	/** Lets the started promises (worker reply, probe) settle. */
	async function settle() {
		for (let round = 0; round < 10; round += 1) {
			await Promise.resolve();
		}
	}

	afterEach(() => {
		globalThis.fetch = realFetch;
		setNavigator(realNavigator);
		g.window = undefined;
		resetOnlineForTest();
	});

	test("does nothing on the server", () => {
		const stop = startOnlineWatch();
		expect(getOnline()).toBe(true);
		stop();
	});

	test("follows the browser's online and offline events until stopped", () => {
		const win = fakeWindow();
		setNavigator({ onLine: true });
		const stop = startOnlineWatch();

		win.handlers.get("offline")?.();
		expect(getOnline()).toBe(false);
		win.handlers.get("online")?.();
		expect(getOnline()).toBe(true);

		stop();
		expect(win.handlers.size).toBe(0);
		expect(win.cleared).toBe(true);
	});

	test("starts offline when the browser says so at start", () => {
		fakeWindow();
		setNavigator({ onLine: false });
		startOnlineWatch();
		expect(getOnline()).toBe(false);
	});

	test("a worker that saw requests fail is believed until a probe reaches the server", async () => {
		fakeWindow();
		const { probed, probes } = probeAnswers(
			() => new Response(null, { status: 503 })
		);
		setNavigator({
			onLine: true,
			serviceWorker: {
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				controller: {
					postMessage(_message: unknown, ports: MessagePort[]) {
						ports[0]?.postMessage({ ok: true, result: { networkOk: false } });
					},
				},
			},
		});
		startOnlineWatch();
		// The worker's reply arrives, the page asks the server at once.
		await probed;
		await settle();

		expect(getOnline()).toBe(false);
		expect(probes).toHaveLength(1);
		expect(probes[0]?.url).toBe("/sw.js");
		expect(probes[0]?.init).toMatchObject({
			cache: "no-store",
			method: "HEAD",
		});
	});

	test("the interval probe ends the offline state when the server answers", async () => {
		const win = fakeWindow();
		setNavigator({ onLine: true });
		let reachable = false;
		const { probes } = probeAnswers(() => {
			if (!reachable) {
				throw new TypeError("Failed to fetch");
			}
			return new Response(null, { status: 200 });
		});
		startOnlineWatch();
		dispatchOnlineForTest({ type: "requests", ok: false });

		win.tick?.();
		await settle();
		expect(getOnline()).toBe(false);

		reachable = true;
		win.tick?.();
		await settle();
		expect(getOnline()).toBe(true);
		expect(probes).toHaveLength(2);

		// Online: the interval does not probe at all.
		win.tick?.();
		await settle();
		expect(probes).toHaveLength(2);
	});

	test("the interval catches a missed offline event", () => {
		const win = fakeWindow();
		const nav = { onLine: true };
		setNavigator(nav);
		probeAnswers(() => {
			throw new TypeError("Failed to fetch");
		});
		startOnlineWatch();
		nav.onLine = false;

		win.tick?.();
		expect(getOnline()).toBe(false);
	});
});
