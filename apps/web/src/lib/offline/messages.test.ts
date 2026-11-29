import { describe, expect, test } from "bun:test";
import { OUTBOX_DATABASE, USER_CACHES } from "./config";
import {
	type PurgeDeps,
	purgeUserDataWith,
	sendToWorker,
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
