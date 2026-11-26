import { describe, expect, test } from "bun:test";
import type { DeviceTokenStatus } from "./auth.ts";
import {
	parseDeviceCodeResponse,
	parseDeviceTokenResponse,
	runDevicePoll,
} from "./auth.ts";

describe("device authorization responses", () => {
	test("parses approved, pending, and slow-down responses", () => {
		expect(parseDeviceTokenResponse({ access_token: "access-token" })).toEqual({
			status: "authorized",
			token: "access-token",
		});
		expect(
			parseDeviceTokenResponse({ error: "authorization_pending" }),
		).toEqual({
			status: "pending",
		});
		expect(parseDeviceTokenResponse({ error: "slow_down" })).toEqual({
			status: "slow-down",
		});
	});

	test("stops on expiry, denial, unknown states, and missing status", () => {
		expect(parseDeviceTokenResponse({ error: "expired_token" })).toEqual({
			status: "expired",
		});
		expect(parseDeviceTokenResponse({ error: "access_denied" })).toEqual({
			status: "denied",
		});
		expect(() => parseDeviceTokenResponse({ error: "server_error" })).toThrow(
			"Device authorization failed",
		);
		expect(() => parseDeviceTokenResponse({})).toThrow("no token or status");
		expect(() => parseDeviceTokenResponse({ access_token: "" })).toThrow(
			"invalid token response",
		);
	});

	test("rejects incomplete device-code responses", () => {
		expect(() =>
			parseDeviceCodeResponse({
				device_code: "device",
				user_code: "ABCD-EFGH",
				verification_uri: "https://updatenight.com/device",
				expires_in: 0,
			}),
		).toThrow("invalid code response");
	});
});

describe("device authorization polling", () => {
	test("adds five seconds after slow_down and saves an approved token", async () => {
		let currentTime = 0;
		const savedTokens: string[] = [];
		const waits: number[] = [];
		const results: DeviceTokenStatus[] = [
			{ status: "pending" },
			{ status: "slow-down" },
			{ status: "authorized", token: "access-token" },
		];
		await runDevicePoll({
			expiresInSeconds: 60,
			intervalSeconds: 2,
			poll: async () => {
				const result = results.shift();
				if (!result) {
					throw new Error("Missing fake poll result");
				}
				return result;
			},
			saveToken: async (token) => {
				savedTokens.push(token);
			},
			sleep: async (milliseconds) => {
				waits.push(milliseconds);
				currentTime += milliseconds;
			},
			now: () => currentTime,
		});

		expect(waits).toEqual([5_000, 5_000, 10_000]);
		expect(savedTokens).toEqual(["access-token"]);
	});

	test("does not poll past the device-code expiry", async () => {
		let currentTime = 0;
		let pollCount = 0;
		await expect(
			runDevicePoll({
				expiresInSeconds: 5,
				intervalSeconds: 5,
				poll: async () => {
					pollCount += 1;
					return { status: "pending" };
				},
				saveToken: async () => {},
				sleep: async (milliseconds) => {
					currentTime += milliseconds;
				},
				now: () => currentTime,
			}),
		).rejects.toThrow("Authorization timed out");
		expect(pollCount).toBe(0);
	});
});
