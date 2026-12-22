import { describe, expect, test } from "bun:test";
import {
	createSessionRetry,
	SESSION_RETRY_MS,
	sessionUnread,
} from "./viewer-state";

describe("a session read that failed", () => {
	test("a busy or unreachable server does not mean signed out", () => {
		expect(
			sessionUnread({ data: null, error: { status: 429 }, isPending: false })
		).toBe(true);
		expect(sessionUnread({ data: null, error: {}, isPending: false })).toBe(
			true
		);
	});

	test("an answer without a session, or a 401, does", () => {
		expect(sessionUnread({ data: null, error: null, isPending: false })).toBe(
			false
		);
		expect(
			sessionUnread({ data: null, error: { status: 401 }, isPending: false })
		).toBe(false);
	});

	test("a session kept from before still counts", () => {
		expect(
			sessionUnread({
				data: { user: {} },
				error: { status: 500 },
				isPending: false,
			})
		).toBe(false);
	});

	test("two readers share one new try, and the tries end", () => {
		const runs: (() => void)[] = [];
		const waits: number[] = [];
		let asked = 0;
		const retry = createSessionRetry((run, ms) => {
			runs.push(run);
			waits.push(ms);
		});
		const ask = () => {
			asked += 1;
		};
		for (let round = 0; round < 6; round += 1) {
			retry.schedule(ask);
			retry.schedule(ask);
			runs.shift()?.();
		}
		expect(asked).toBe(SESSION_RETRY_MS.length);
		expect(waits).toEqual([...SESSION_RETRY_MS]);
	});
});
