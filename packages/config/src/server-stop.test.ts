import { describe, expect, it, mock } from "bun:test";
import { sleep } from "bun";
import { createServerStop } from "./server-stop.ts";

const HOUR_MS = 60 * 60 * 1000;

describe("the stop of the server", () => {
	it("knows a step until it ends, also when it fails", async () => {
		const stop = createServerStop();
		const step = Promise.withResolvers<string>();
		const held = stop.hold("mail", () => step.promise);
		const broken = stop.hold("copies", () => Promise.reject(new Error("no")));
		expect(stop.inHand()).toEqual(["mail", "copies"]);
		await expect(broken).rejects.toThrow("no");
		expect(stop.inHand()).toEqual(["mail"]);
		step.resolve("done");
		expect(await held).toBe("done");
		expect(stop.inHand()).toEqual([]);
	});

	it("starts no job after it began", async () => {
		const stop = createServerStop();
		const before = mock(() => undefined);
		const after = mock(() => undefined);
		stop.setTimer(before, 0);
		await sleep(5);
		stop.setTimer(after, 0);
		stop.begin();
		await sleep(5);
		expect(before).toHaveBeenCalledTimes(1);
		expect(after).not.toHaveBeenCalled();
		expect(stop.stopping()).toBe(true);
	});

	it("ends the waits of the jobs", async () => {
		const stop = createServerStop();
		const waiting = stop.sleep(HOUR_MS);
		stop.begin();
		await waiting;
		await stop.sleep(HOUR_MS);
	});
});
