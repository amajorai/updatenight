import { describe, expect, it, mock } from "bun:test";
import { withLoggedErrors } from "../../../test-fixtures/logged-errors.ts";
import {
	accountsOfBillingEvent,
	noteBillingEvent,
	startProDiscord,
} from "./server.ts";
import { seatUpdate } from "./store.ts";

const EVENT = JSON.stringify({
	data: { customer: { external_id: "ada" }, metadata: { userId: "ada" } },
	type: "subscription.updated",
});

describe("billing events", () => {
	it("finds the member wherever the event names them", () => {
		expect(accountsOfBillingEvent(EVENT)).toEqual(["ada"]);
		expect(
			accountsOfBillingEvent('{"data":{"customer_external_id":"bob"}}')
		).toEqual(["bob"]);
		for (const body of ["", "null", "[]", '{"data":null}', '{"data":{}}']) {
			expect(accountsOfBillingEvent(body)).toEqual([]);
		}
	});

	it("has the job look at the member's place", async () => {
		const markDue = mock((_userId: string, _now: Date) => Promise.resolve());
		await noteBillingEvent(EVENT, { markDue, on: () => true });
		expect(markDue.mock.calls.map(([userId]) => userId)).toEqual(["ada"]);
	});

	it("does nothing while the group is off, and never fails the webhook", async () => {
		const markDue = mock((_userId: string, _now: Date) =>
			Promise.reject(new Error("no database"))
		);
		await noteBillingEvent(EVENT, { markDue, on: () => false });
		expect(markDue).not.toHaveBeenCalled();
		const { lines } = await withLoggedErrors(() =>
			noteBillingEvent(EVENT, { markDue, on: () => true })
		);
		expect(lines).toHaveLength(1);
		expect(lines[0]).not.toContain("ada");
	});
});

describe("the ticker", () => {
	it("runs again after a failed round, until it is stopped", async () => {
		const timers: (() => void)[] = [];
		const run = mock(() => Promise.reject(new Error("down")));
		const log = mock((_line: string) => undefined);
		const ticker = startProDiscord({
			clearTimer: () => undefined,
			log,
			run,
			setTimer: (work) => timers.push(work),
		});
		expect(timers).toHaveLength(1);
		await ticker.tick();
		expect(log).toHaveBeenCalledWith("down");
		timers[0]?.();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(run).toHaveBeenCalledTimes(2);
		expect(timers).toHaveLength(2);
		ticker.stop();
		timers[1]?.();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(timers).toHaveLength(2);
	});
});

describe("seatUpdate", () => {
	it("sets values, removes nulls and gives the place back", () => {
		expect(
			seatUpdate({ attempts: 0, discordUserId: null, state: "ended" }, true)
		).toEqual({
			$set: { attempts: 0, state: "ended" },
			$unset: { discordUserId: 1, leaseUntil: 1 },
		});
		expect(seatUpdate({}, true)).toEqual({ $unset: { leaseUntil: 1 } });
	});
});
