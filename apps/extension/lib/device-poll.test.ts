import { describe, expect, it } from "bun:test";
import { runDeviceAuthorizationPoll } from "./device-poll";

describe("extension device authorization polling", () => {
	it("waits for pending authorization and stores the approved token", async () => {
		const controller = new AbortController();
		let now = 0;
		let pollCount = 0;
		const waits: number[] = [];
		const tokens: string[] = [];
		const failures: string[] = [];

		await runDeviceAuthorizationPoll({
			expiresInSeconds: 10,
			intervalSeconds: 1,
			signal: controller.signal,
			wait: async (milliseconds) => {
				waits.push(milliseconds);
				now += milliseconds;
			},
			poll: async () => {
				pollCount += 1;
				return pollCount === 1
					? { status: "pending" }
					: { status: "authorized", token: "access-token" };
			},
			onAuthorized: async (token) => {
				tokens.push(token);
			},
			onFailure: (reason) => {
				failures.push(reason);
			},
			now: () => now,
		});

		expect(waits).toEqual([1000, 1000]);
		expect(pollCount).toBe(2);
		expect(tokens).toEqual(["access-token"]);
		expect(failures).toEqual([]);
	});

	it("increases the polling interval after slow_down and stops at expiry", async () => {
		const controller = new AbortController();
		let now = 0;
		let pollCount = 0;
		const waits: number[] = [];
		const failures: string[] = [];

		await runDeviceAuthorizationPoll({
			expiresInSeconds: 10,
			intervalSeconds: 1,
			signal: controller.signal,
			wait: async (milliseconds) => {
				waits.push(milliseconds);
				now += milliseconds;
			},
			poll: async () => {
				pollCount += 1;
				return pollCount === 1
					? { status: "slow_down" }
					: { status: "pending" };
			},
			onAuthorized: async () => undefined,
			onFailure: (reason) => {
				failures.push(reason);
			},
			now: () => now,
		});

		expect(waits).toEqual([1000, 6000, 3000]);
		expect(pollCount).toBe(2);
		expect(failures).toEqual(["expired"]);
	});

	it("stops without reporting failure when the user cancels", async () => {
		const controller = new AbortController();
		let pollCount = 0;
		const failures: string[] = [];

		await runDeviceAuthorizationPoll({
			expiresInSeconds: 600,
			intervalSeconds: 5,
			signal: controller.signal,
			wait: async () => controller.abort(),
			poll: async () => {
				pollCount += 1;
				return { status: "pending" };
			},
			onAuthorized: async () => undefined,
			onFailure: (reason) => {
				failures.push(reason);
			},
		});

		expect(pollCount).toBe(0);
		expect(failures).toEqual([]);
	});

	it("keeps retrying transient network failures only until the code expires", async () => {
		const controller = new AbortController();
		let now = 0;
		let pollCount = 0;
		const failures: string[] = [];

		await runDeviceAuthorizationPoll({
			expiresInSeconds: 3,
			intervalSeconds: 1,
			signal: controller.signal,
			wait: async (milliseconds) => {
				now += milliseconds;
			},
			poll: async () => {
				pollCount += 1;
				throw new Error("network unavailable");
			},
			onAuthorized: async () => undefined,
			onFailure: (reason) => {
				failures.push(reason);
			},
			now: () => now,
		});

		expect(pollCount).toBe(2);
		expect(failures).toEqual(["expired"]);
	});
});
