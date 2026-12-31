import { describe, expect, test } from "bun:test";
import type { DeviceTokenStatus } from "./auth.ts";
import {
	getVerificationUrl,
	openExternalUrl,
	parseDeviceCodeResponse,
	parseDeviceTokenResponse,
	requestDeviceToken,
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

	test("removes terminal control characters from a server error", () => {
		expect(() =>
			parseDeviceTokenResponse({ error: "bad\u001b[2J\u0007\u009b1mnews" }),
		).toThrow("Device authorization failed: bad[2J1mnews");
	});
});

describe("device authorization links", () => {
	test("adds the user code as an encoded query value", () => {
		const url = getVerificationUrl({
			user_code: "AB CD&x=1",
			verification_uri: "https://updatenight.com/device",
		});
		expect(url.searchParams.get("user_code")).toBe("AB CD&x=1");
		expect(url.href).toBe(
			"https://updatenight.com/device?user_code=AB+CD%26x%3D1",
		);
		expect(
			getVerificationUrl({
				user_code: "ABCD-EFGH",
				verification_uri: "https://updatenight.com/device",
				verification_uri_complete:
					"https://updatenight.com/device?user_code=ABCD-EFGH",
			}).href,
		).toBe("https://updatenight.com/device?user_code=ABCD-EFGH");
		expect(
			getVerificationUrl({
				user_code: "ABCD-EFGH",
				verification_uri: "http://localhost:3000/device",
			}).hostname,
		).toBe("localhost");
	});

	test("rejects verification links that are not safe to open", () => {
		for (const verificationUri of [
			"http://updatenight.com/device",
			"file:///tmp/device",
			"javascript:alert(1)",
			"https://user:pass@updatenight.com/device",
			"https://updatenight.com/device\u001b[2J",
		]) {
			expect(() =>
				getVerificationUrl({
					user_code: "ABCD-EFGH",
					verification_uri: verificationUri,
				}),
			).toThrow("insecure verification URL");
		}
	});

	test("does not start a browser for an unsafe link", () => {
		expect(() => openExternalUrl("file:///tmp/device")).toThrow(
			"Only HTTPS links and localhost HTTP links can be opened.",
		);
		expect(() => openExternalUrl("https://user:pass@example.com")).toThrow(
			"cannot contain credentials",
		);
		expect(() => openExternalUrl("https://example.com/\n")).toThrow(
			"cannot contain control characters",
		);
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

	test("goes on after a poll without a usable answer", async () => {
		const answers: (() => Response)[] = [
			() => {
				throw new TypeError("connection reset");
			},
			() => {
				throw new DOMException("timed out", "TimeoutError");
			},
			() => new Response("<html>Bad gateway</html>", { status: 502 }),
			() => Response.json({ message: "Too many requests" }, { status: 429 }),
			() => new Response("<html>Sign in to the network</html>"),
			() => Response.json({ access_token: "access-token" }),
		];
		let currentTime = 0;
		const savedTokens: string[] = [];
		await runDevicePoll({
			expiresInSeconds: 600,
			intervalSeconds: 5,
			poll: () =>
				requestDeviceToken("https://updatenight.com", "device", async () => {
					const answer = answers.shift();
					if (!answer) {
						throw new Error("Missing fake answer");
					}
					return answer();
				}),
			saveToken: async (token) => {
				savedTokens.push(token);
			},
			sleep: async (milliseconds) => {
				currentTime += milliseconds;
			},
			now: () => currentTime,
		});
		expect(savedTokens).toEqual(["access-token"]);
		expect(answers).toEqual([]);
	});

	test("still stops when the server refuses the code", async () => {
		await expect(
			requestDeviceToken("https://updatenight.com", "device", async () =>
				Response.json({ error: "invalid_grant" }, { status: 400 }),
			),
		).rejects.toThrow("Device authorization failed: invalid_grant");
	});

	test("says that nothing answered when the code runs out", async () => {
		let currentTime = 0;
		await expect(
			runDevicePoll({
				expiresInSeconds: 30,
				intervalSeconds: 5,
				poll: async () => ({ status: "unreachable" }),
				saveToken: async () => {},
				sleep: async (milliseconds) => {
					currentTime += milliseconds;
				},
				now: () => currentTime,
			}),
		).rejects.toThrow("Update Night did not answer");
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
