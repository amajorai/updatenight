import { beforeEach, describe, expect, test } from "bun:test";
import { isDeviceClient } from "@updatenight/config/device-clients";
import { DeviceApprovalView } from "@updatenight/ui/components/device-approval-view";
import {
	type DeviceApprovalClient,
	type DeviceRequest,
	loadDeviceRequest,
	runDeviceAction,
} from "@updatenight/ui/lib/device-approval";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createAuthClient } from "better-auth/client";
import { deviceAuthorizationClient } from "better-auth/client/plugins";
import { deviceAuthorization } from "better-auth/plugins";
import { renderToStaticMarkup } from "react-dom/server";

// The device sign-in of the approval page against the real better-auth
// server and client, in memory: the server is set up as packages/auth sets
// it (validateClient), the page logic and view are the ones both web apps
// use. From better-auth 1.6.11 approve and deny are refused until the same
// signed-in account has loaded the code with GET /device.

const BASE = "http://localhost:3000";
const DISABLED_APPROVE = /<button[^>]*disabled=""[^>]*>Approve<\/button>/;
const ENABLED_APPROVE = /<button(?![^>]*disabled="")[^>]*>Approve<\/button>/;

let auth: ReturnType<typeof makeAuth>;

function makeAuth() {
	return betterAuth({
		baseURL: BASE,
		database: memoryAdapter({
			account: [],
			deviceCode: [],
			session: [],
			user: [],
			verification: [],
		}),
		emailAndPassword: { enabled: true },
		plugins: [
			deviceAuthorization({
				validateClient: isDeviceClient,
				verificationUri: `${BASE}/device`,
			}),
		],
		secret: "device-flow-test-secret-with-more-than-32-characters",
	});
}

const handle = (path: string, init: RequestInit = {}) =>
	auth.handler(
		new Request(`${BASE}/api/auth${path}`, {
			...init,
			headers: {
				"content-type": "application/json",
				origin: BASE,
				...(init.headers as Record<string, string> | undefined),
			},
		})
	);

async function startDeviceSignIn(clientId: string) {
	const response = await handle("/device/code", {
		body: JSON.stringify({ client_id: clientId }),
		method: "POST",
	});
	return {
		body: (await response.json()) as {
			device_code?: string;
			error?: string;
			user_code?: string;
		},
		status: response.status,
	};
}

async function signUp(email: string): Promise<string> {
	const response = await handle("/sign-up/email", {
		body: JSON.stringify({ email, name: email, password: "password-1234" }),
		method: "POST",
	});
	expect(response.status).toBe(200);
	return response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");
}

async function poll(deviceCode: string, clientId = "updatenight-cli") {
	const response = await handle("/device/token", {
		body: JSON.stringify({
			client_id: clientId,
			device_code: deviceCode,
			grant_type: "urn:ietf:params:oauth:grant-type:device_code",
		}),
		method: "POST",
	});
	return (await response.json()) as { access_token?: string; error?: string };
}

/** The web app's client, signed in with the cookie, served by the test server. */
function pageClient(cookie: string): DeviceApprovalClient {
	return createAuthClient({
		baseURL: BASE,
		fetchOptions: {
			customFetchImpl: (input, init) => auth.handler(new Request(input, init)),
			headers: { cookie, origin: BASE },
		},
		plugins: [deviceAuthorizationClient()],
	});
}

function render(request: DeviceRequest, actionError: string | null = null) {
	return renderToStaticMarkup(
		<DeviceApprovalView
			actionError={actionError}
			header={null}
			onApprove={() => undefined}
			onDeny={() => undefined}
			processing={false}
			request={request}
			userCode="CODE"
		/>
	);
}

beforeEach(() => {
	auth = makeAuth();
});

describe("device sign-in approval", () => {
	test("only the CLI, the extension and the MCP server can start a device sign-in", async () => {
		const refused = await startDeviceSignIn("attacker-app");
		expect(refused.status).toBe(400);
		expect(refused.body.error).toBe("invalid_client");
		expect((await startDeviceSignIn("updatenight-cli")).status).toBe(200);
		expect((await startDeviceSignIn("updatenight-extension")).status).toBe(200);
		expect((await startDeviceSignIn("updatenight-mcp")).status).toBe(200);
	});

	test("an approval without loading the code first is refused, and the page shows it", async () => {
		const { body } = await startDeviceSignIn("updatenight-cli");
		const client = pageClient(await signUp("alice@example.com"));

		const message = await runDeviceAction(
			client,
			"approve",
			body.user_code ?? ""
		);
		expect(message).toBe(
			"This sign-in has not been checked yet. Reload the page and try again."
		);
		// Nothing was approved: the device is still waiting.
		expect((await poll(body.device_code ?? "")).error).toBe(
			"authorization_pending"
		);

		const html = render({ state: "loading" }, message);
		expect(html).toContain('role="alert"');
		expect(html).toContain(message ?? "");
		expect(html).toMatch(DISABLED_APPROVE);
	});

	test("after loading the code the page names the app, and approving signs the device in", async () => {
		const { body } = await startDeviceSignIn("updatenight-cli");
		const client = pageClient(await signUp("alice@example.com"));

		const request = await loadDeviceRequest(client, body.user_code ?? "");
		expect(request).toEqual({
			clientName: "Update Night CLI",
			scope: "",
			state: "ready",
		});
		const html = render(request);
		expect(html).toContain("Update Night CLI");
		expect(html).toContain("Only approve a sign-in you started yourself.");
		expect(html).toMatch(ENABLED_APPROVE);

		expect(
			await runDeviceAction(client, "approve", body.user_code ?? "")
		).toBeNull();
		expect((await poll(body.device_code ?? "")).access_token).toBeString();
	});

	test("another account cannot see or approve a code someone else opened", async () => {
		const { body } = await startDeviceSignIn("updatenight-extension");
		const alice = pageClient(await signUp("alice@example.com"));
		const mallory = pageClient(await signUp("mallory@example.com"));

		await loadDeviceRequest(alice, body.user_code ?? "");
		const request = await loadDeviceRequest(mallory, body.user_code ?? "");
		expect(request.state).toBe("refused");
		expect(render(request)).toMatch(DISABLED_APPROVE);
		expect(render(request)).not.toContain("Update Night browser extension");

		expect(
			await runDeviceAction(mallory, "approve", body.user_code ?? "")
		).toBe(
			"This sign-in was opened by another account. Start the sign-in again from your device."
		);
		expect(
			(await poll(body.device_code ?? "", "updatenight-extension")).error
		).toBe("authorization_pending");
	});

	test("deny after loading the code refuses the device", async () => {
		const { body } = await startDeviceSignIn("updatenight-cli");
		const client = pageClient(await signUp("alice@example.com"));

		await loadDeviceRequest(client, body.user_code ?? "");
		expect(
			await runDeviceAction(client, "deny", body.user_code ?? "")
		).toBeNull();
		expect((await poll(body.device_code ?? "")).error).toBe("access_denied");
	});

	test("an unknown or used code is shown as an error with Approve disabled", async () => {
		const client = pageClient(await signUp("alice@example.com"));
		const request = await loadDeviceRequest(client, "NOPE1234");
		expect(request.state).toBe("refused");
		const html = render(request);
		expect(html).toContain('role="alert"');
		expect(html).toMatch(DISABLED_APPROVE);
	});
});
