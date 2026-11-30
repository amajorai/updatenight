import { afterEach, describe, expect, test } from "bun:test";
import { OUTBOX_DATABASE, USER_CACHES } from "./config";
import {
	type PurgeDeps,
	purgeUserDataWith,
	reportSession,
	sendToWorker,
	subscribeWorkerEvents,
	type WorkerMessage,
} from "./messages";

function fakeDeps(send: PurgeDeps["send"]) {
	const log: string[] = [];
	const sent: WorkerMessage[] = [];
	const deps: PurgeDeps = {
		send: (message, timeoutMs) => {
			sent.push(message);
			return send(message, timeoutMs);
		},
		deleteCaches: (names) => {
			log.push(...names.map((name) => `cache:${name}`));
			return Promise.resolve();
		},
		deleteDatabase: (name) => {
			log.push(`database:${name}`);
			return Promise.resolve();
		},
	};
	return { deps, log, sent };
}

describe("purge of the visitor's data from the page", () => {
	test("the worker does it when it answers", async () => {
		const { deps, log, sent } = fakeDeps(() =>
			Promise.resolve({ ok: true, result: true })
		);
		expect(await purgeUserDataWith(deps)).toBe("worker");
		expect(sent).toEqual([{ type: "un:purge-user" }]);
		expect(log).toEqual([]);
	});

	test("the page deletes both user caches and the outbox when no worker answers", async () => {
		const expected = [
			...USER_CACHES.map((name) => `cache:${name}`),
			`database:${OUTBOX_DATABASE}`,
		];
		for (const send of [
			() => Promise.resolve(null),
			() => Promise.resolve({ ok: false }),
			() => Promise.reject(new Error("no worker")),
		]) {
			const { deps, log } = fakeDeps(send);
			expect(await purgeUserDataWith(deps)).toBe("page");
			expect(log).toEqual(expected);
		}
	});

	test("never rejects, also when the deletion fails", async () => {
		const deps: PurgeDeps = {
			send: () => Promise.resolve(null),
			deleteCaches: () => Promise.reject(new Error("storage error")),
			deleteDatabase: () => Promise.reject(new Error("storage error")),
		};
		expect(await purgeUserDataWith(deps)).toBe("page");
	});
});

describe("sendToWorker", () => {
	test("resolves to null where there is no service worker", async () => {
		expect(await sendToWorker({ type: "un:status" })).toBeNull();
	});
});

describe("talking to the worker", () => {
	const realNavigator = globalThis.navigator;

	function withWorker(serviceWorker: unknown) {
		Object.defineProperty(globalThis, "navigator", {
			value: { serviceWorker },
			configurable: true,
			writable: true,
		});
	}

	/** A worker that answers each message on the port it was given. */
	function answeringWorker(answer: (message: WorkerMessage) => unknown) {
		const received: WorkerMessage[] = [];
		return {
			received,
			worker: {
				postMessage(message: WorkerMessage, ports: MessagePort[]) {
					received.push(message);
					const reply = answer(message);
					if (reply !== undefined) {
						ports[0]?.postMessage(reply);
					}
				},
			},
		};
	}

	afterEach(() => {
		Object.defineProperty(globalThis, "navigator", {
			value: realNavigator,
			configurable: true,
			writable: true,
		});
	});

	test("the controlling worker gets the message and its reply comes back", async () => {
		const { received, worker } = answeringWorker(() => ({
			ok: true,
			result: { networkOk: true },
		}));
		withWorker({ controller: worker });

		expect(await sendToWorker({ type: "un:status" })).toEqual({
			ok: true,
			result: { networkOk: true },
		});
		expect(received).toEqual([{ type: "un:status" }]);
	});

	test("without a controller the active worker of the registration is used", async () => {
		const { received, worker } = answeringWorker(() => ({ ok: true }));
		const scopes: string[] = [];
		withWorker({
			controller: null,
			getRegistration: (scope: string) => {
				scopes.push(scope);
				return Promise.resolve({ active: worker });
			},
		});

		expect(await sendToWorker({ type: "un:skip-waiting" })).toEqual({
			ok: true,
		});
		expect(scopes).toEqual(["/"]);
		expect(received).toEqual([{ type: "un:skip-waiting" }]);
	});

	test("no registered worker, a worker that stays silent or one that throws give null", async () => {
		withWorker({
			controller: null,
			getRegistration: () => Promise.resolve(undefined),
		});
		expect(await sendToWorker({ type: "un:status" })).toBeNull();

		withWorker({ controller: answeringWorker(() => undefined).worker });
		expect(await sendToWorker({ type: "un:status" }, 1)).toBeNull();

		withWorker({
			controller: {
				postMessage() {
					throw new Error("worker is gone");
				},
			},
		});
		expect(await sendToWorker({ type: "un:status" })).toBeNull();
	});

	test("the session report is true only when the worker purged", async () => {
		const purged = answeringWorker(() => ({ ok: true, result: true }));
		withWorker({ controller: purged.worker });
		expect(await reportSession("user-1")).toBe(true);
		expect(purged.received).toEqual([{ type: "un:session", userId: "user-1" }]);

		withWorker({
			controller: answeringWorker(() => ({ ok: true, result: false })).worker,
		});
		expect(await reportSession(null)).toBe(false);

		withWorker({
			controller: answeringWorker(() => ({ ok: false, result: true })).worker,
		});
		expect(await reportSession("user-1")).toBe(false);
	});

	test("only the worker's own events reach the listener, until it unsubscribes", () => {
		const handlers = new Set<(event: { data: unknown }) => void>();
		withWorker({
			addEventListener: (
				_type: string,
				handler: (event: { data: unknown }) => void
			) => handlers.add(handler),
			removeEventListener: (
				_type: string,
				handler: (event: { data: unknown }) => void
			) => handlers.delete(handler),
		});
		const seen: unknown[] = [];
		const stop = subscribeWorkerEvents((event) => seen.push(event));
		const emit = (data: unknown) => {
			for (const handler of handlers) {
				handler({ data });
			}
		};

		emit({ type: "un:network", ok: false });
		emit({ type: "un:purged", reason: "user-changed" });
		emit({ type: "un:warm" });
		emit("un:network");
		emit(null);
		expect(seen).toEqual([
			{ type: "un:network", ok: false },
			{ type: "un:purged", reason: "user-changed" },
		]);

		stop();
		expect(handlers.size).toBe(0);
	});

	test("without service worker support nothing is subscribed", () => {
		Object.defineProperty(globalThis, "navigator", {
			value: {},
			configurable: true,
			writable: true,
		});
		const stop = subscribeWorkerEvents(() => undefined);
		expect(typeof stop).toBe("function");
		stop();
	});
});
