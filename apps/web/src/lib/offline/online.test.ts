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
