import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";

const originalFetch = globalThis.fetch;
const { pollForToken, sendSignOut, startDeviceFlow } = await import("./auth");

beforeEach(() => {
	globalThis.fetch = originalFetch;
});

afterAll(() => {
	globalThis.fetch = originalFetch;
});

describe("extension device authorization API", () => {
	it("keeps the API expiry and verification URL in the device flow", async () => {
		const fetchMock = Object.assign(mock(async () =>
			new Response(
				JSON.stringify({
					device_code: "device-1",
					user_code: "ABCD-EFGH",
					verification_uri: "https://updatenight.com/device",
					verification_uri_complete:
						"https://updatenight.com/device?user_code=ABCD-EFGH",
					interval: 3,
					expires_in: 600,
				}),
				{ status: 200 }
			)
		), { preconnect: () => undefined });
		globalThis.fetch = fetchMock;

		expect(await startDeviceFlow()).toEqual({
			deviceCode: "device-1",
			userCode: "ABCD-EFGH",
			verificationUri: "https://updatenight.com/device",
			verificationUriComplete:
				"https://updatenight.com/device?user_code=ABCD-EFGH",
			interval: 3,
			expiresIn: 600,
		});
	});

	it("rejects a device flow response without a valid expiry", async () => {
		globalThis.fetch = Object.assign(mock(async () =>
			new Response(
				JSON.stringify({
					device_code: "device-1",
					user_code: "ABCD-EFGH",
					verification_uri: "https://updatenight.com/device",
					expires_in: 0,
				}),
				{ status: 200 }
			)
		), { preconnect: () => undefined });

		await expect(startDeviceFlow()).rejects.toThrow("invalid expiry");
	});

	it("normalizes polling states and sends the device grant fields", async () => {
		const fetchMock = Object.assign(mock(async () =>
			new Response(JSON.stringify({ error: "slow_down" }), { status: 400 })
		), { preconnect: () => undefined });
		globalThis.fetch = fetchMock;
		const controller = new AbortController();

		expect(await pollForToken("device-1", controller.signal)).toEqual({
			status: "slow_down",
		});
		expect(fetchMock).toHaveBeenCalledWith(
			"https://api.updatenight.com/api/auth/device/token",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({
					grant_type: "urn:ietf:params:oauth:grant-type:device_code",
					device_code: "device-1",
					client_id: "updatenight-extension",
				}),
				signal: controller.signal,
			})
		);
	});

	it("sends the sign-out to the API", async () => {
		const fetchMock = Object.assign(mock(async () =>
			new Response(JSON.stringify({ success: true }), { status: 200 })
		), { preconnect: () => undefined });
		globalThis.fetch = fetchMock;

		await sendSignOut("extension-token");
		expect(fetchMock).toHaveBeenCalledWith(
			"https://api.updatenight.com/api/auth/sign-out",
			expect.objectContaining({
				method: "POST",
				credentials: "omit",
				headers: { "Content-Type": "application/json", Authorization: "Bearer extension-token" },
				keepalive: true,
			})
		);

		globalThis.fetch = Object.assign(mock(async () => {
			throw new TypeError("Failed to fetch");
		}), { preconnect: () => undefined });
		expect(await sendSignOut("extension-token")).toBeUndefined();
	});

	it("ends the wait when the server no longer knows the code", async () => {
		globalThis.fetch = Object.assign(mock(async () =>
			new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
		), { preconnect: () => undefined });

		expect(await pollForToken("device-1", new AbortController().signal)).toEqual({ status: "expired" });
	});
});
