import { describe, expect, test } from "bun:test";
import {
	deviceErrorMessage,
	readDeviceRequest,
	runDeviceAction,
} from "./device-approval";

describe("readDeviceRequest", () => {
	test("names a known app and keeps its scope", () => {
		expect(
			readDeviceRequest({
				data: {
					client_id: "updatenight-extension",
					scope: " read ",
					status: "pending",
				},
			})
		).toEqual({
			clientName: "Update Night browser extension",
			scope: "read",
			state: "ready",
		});
	});

	test("an unknown app cannot be approved, only denied", () => {
		expect(
			readDeviceRequest({
				data: { client_id: "attacker-app", status: "pending" },
			})
		).toEqual({
			canDeny: true,
			message:
				"An app Update Night does not know is asking to sign in. Deny it.",
			state: "refused",
		});
	});

	test("no app named means another account holds the code", () => {
		const request = readDeviceRequest({ data: { status: "pending" } });
		expect(request.state).toBe("refused");
		expect(request.state === "refused" && request.canDeny).toBe(false);
	});

	test("a used code or a server error is refused", () => {
		expect(
			readDeviceRequest({
				data: { client_id: "updatenight-cli", status: "approved" },
			}).state
		).toBe("refused");
		expect(
			readDeviceRequest({
				error: { error_description: "User code has expired" },
			})
		).toEqual({
			canDeny: false,
			message:
				"User code has expired. Start the sign-in again from your device.",
			state: "refused",
		});
	});
});

describe("deviceErrorMessage", () => {
	test("explains the refusals of better-auth 1.6.11 and later", () => {
		expect(
			deviceErrorMessage({
				error: "invalid_request",
				error_description:
					"Device code has not been claimed by a verifying session; call `GET /device` with the `user_code` while signed in before approving or denying",
			})
		).toBe(
			"This sign-in has not been checked yet. Reload the page and try again."
		);
		expect(deviceErrorMessage({ error: "access_denied" })).toBe(
			"This sign-in was opened by another account. Start the sign-in again from your device."
		);
		expect(deviceErrorMessage({ statusText: "Bad Request" })).toBe(
			"This sign-in could not be completed. Start the sign-in again from your device."
		);
	});
});

describe("runDeviceAction", () => {
	const reject = () => Promise.reject(new Error("offline"));
	const client = {
		device: Object.assign(reject, { approve: reject, deny: reject }),
	};

	test("a failed request is an error, not a success", async () => {
		expect(await runDeviceAction(client, "approve", "CODE")).toBe(
			"The request did not reach Update Night. Check your connection and try again."
		);
	});
});
