import { deviceClientName } from "@updatenight/config/device-clients";

/** The error of a Better Auth client call, as far as these pages read it. */
export interface AuthCallError {
	error?: string;
	error_description?: string;
	message?: string;
	statusText?: string;
}

/** The answer of a Better Auth client call: data, or an error. */
export interface AuthCallResult {
	data?: unknown;
	error?: AuthCallError | null;
}

/**
 * The device calls of the Better Auth client (deviceAuthorizationClient):
 * GET /device, POST /device/approve and POST /device/deny.
 */
export interface DeviceApprovalClient {
	device: {
		(input: { query: { user_code: string } }): Promise<AuthCallResult>;
		approve(input: { userCode: string }): Promise<AuthCallResult>;
		deny(input: { userCode: string }): Promise<AuthCallResult>;
	};
}

/** What the approval page knows about the sign-in it is asked to approve. */
export type DeviceRequest =
	| { state: "loading" }
	| { clientName: string; scope: string; state: "ready" }
	// canDeny: the code is held by this account, so it can still be refused.
	| { canDeny: boolean; message: string; state: "refused" };

const START_AGAIN = "Start the sign-in again from your device.";
const NOT_LOADED =
	"This sign-in has not been checked yet. Reload the page and try again.";

function refused(message: string, canDeny = false): DeviceRequest {
	return { canDeny, message, state: "refused" };
}

/** A message for the person at the page, from the error of a device call. */
export function deviceErrorMessage(error: AuthCallError): string {
	if (error.error === "access_denied") {
		return `This sign-in was opened by another account. ${START_AGAIN}`;
	}
	const description = error.error_description || error.message || "";
	// From better-auth 1.6.11 approve and deny are refused until the same
	// account has loaded the code with GET /device.
	if (description.includes("not been claimed")) {
		return NOT_LOADED;
	}
	return description
		? `${description}. ${START_AGAIN}`
		: `This sign-in could not be completed. ${START_AGAIN}`;
}

/**
 * Reads the answer of GET /device. The server names the app (client_id) and
 * the scope only to the account that holds the code, so an answer without
 * them means another account opened it first.
 */
export function readDeviceRequest(result: AuthCallResult): DeviceRequest {
	if (result.error) {
		return refused(deviceErrorMessage(result.error));
	}
	const data = (result.data ?? {}) as {
		client_id?: unknown;
		scope?: unknown;
		status?: unknown;
	};
	if (data.status !== "pending") {
		return refused(`This code has already been used. ${START_AGAIN}`);
	}
	if (data.client_id === undefined) {
		return refused(
			`This sign-in was opened by another account. ${START_AGAIN}`
		);
	}
	const clientName = deviceClientName(data.client_id);
	if (!clientName) {
		return refused(
			"An app Update Night does not know is asking to sign in. Deny it.",
			true
		);
	}
	return {
		clientName,
		scope: typeof data.scope === "string" ? data.scope.trim() : "",
		state: "ready",
	};
}

/** GET /device with the code, while signed in, read for the page. */
export async function loadDeviceRequest(
	client: DeviceApprovalClient,
	userCode: string
): Promise<DeviceRequest> {
	if (!userCode) {
		return refused(`No code was given. ${START_AGAIN}`);
	}
	try {
		return readDeviceRequest(
			await client.device({ query: { user_code: userCode } })
		);
	} catch {
		return refused(
			"The sign-in could not be checked. Check your connection and reload the page."
		);
	}
}

/** Approves or denies; null when it worked, else the message to show. */
export async function runDeviceAction(
	client: DeviceApprovalClient,
	action: "approve" | "deny",
	userCode: string
): Promise<string | null> {
	try {
		const result = await client.device[action]({ userCode });
		return result.error ? deviceErrorMessage(result.error) : null;
	} catch {
		return "The request did not reach Update Night. Check your connection and try again.";
	}
}
