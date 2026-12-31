import { z } from "zod";
import type { Fetcher } from "./api.ts";
import { resolveApiBase } from "./api.ts";
import { type Config, configStore } from "./config.ts";
import { parseBrowserUrl, terminalText } from "./security.ts";

export const CLIENT_ID = "updatenight-cli";

const deviceCodeSchema = z.object({
	device_code: z.string().trim().min(1),
	user_code: z.string().trim().min(1),
	verification_uri: z.string().url(),
	verification_uri_complete: z.string().url().optional(),
	expires_in: z.number().int().positive(),
	interval: z.number().int().positive().optional(),
});

const deviceTokenResponseSchema = z.object({
	access_token: z.string().trim().min(1).optional(),
	error: z.string().trim().min(1).optional(),
});

type DeviceCode = z.infer<typeof deviceCodeSchema>;

export type DeviceTokenStatus =
	| { readonly status: "authorized"; readonly token: string }
	| { readonly status: "pending" }
	| { readonly status: "slow-down" }
	| { readonly status: "unreachable" }
	| { readonly status: "expired" }
	| { readonly status: "denied" };

export interface DevicePollOptions {
	readonly expiresInSeconds: number;
	readonly intervalSeconds: number;
	readonly poll: () => Promise<DeviceTokenStatus>;
	readonly saveToken: (token: string) => Promise<void>;
	readonly sleep?: (milliseconds: number) => Promise<void>;
	readonly now?: () => number;
}

export const parseDeviceCodeResponse = (value: unknown): DeviceCode => {
	const result = deviceCodeSchema.safeParse(value);
	if (!result.success) {
		throw new Error("Device authorization returned an invalid code response.", {
			cause: result.error,
		});
	}
	return result.data;
};

export const parseDeviceTokenResponse = (value: unknown): DeviceTokenStatus => {
	const result = deviceTokenResponseSchema.safeParse(value);
	if (!result.success) {
		throw new Error(
			"Device authorization returned an invalid token response.",
			{
				cause: result.error,
			},
		);
	}

	if (result.data.access_token) {
		return { status: "authorized", token: result.data.access_token };
	}

	switch (result.data.error) {
		case "authorization_pending":
			return { status: "pending" };
		case "slow_down":
			return { status: "slow-down" };
		case "expired_token":
			return { status: "expired" };
		case "access_denied":
			return { status: "denied" };
		default:
			throw new Error(
				result.data.error
					? `Device authorization failed: ${terminalText(result.data.error)}`
					: "Device authorization returned no token or status.",
			);
	}
};

export const runDevicePoll = async ({
	expiresInSeconds,
	intervalSeconds,
	poll,
	saveToken,
	sleep = (milliseconds) =>
		new Promise((resolve) => setTimeout(resolve, milliseconds)),
	now = Date.now,
}: DevicePollOptions): Promise<void> => {
	const deadline = now() + expiresInSeconds * 1000;
	let answered = true;
	let intervalMilliseconds = Math.max(5, intervalSeconds) * 1000;

	while (now() < deadline) {
		const remainingMilliseconds = deadline - now();
		await sleep(Math.min(intervalMilliseconds, remainingMilliseconds));
		if (now() >= deadline) {
			break;
		}

		const result = await poll();
		answered = result.status !== "unreachable";
		switch (result.status) {
			case "authorized":
				await saveToken(result.token);
				return;
			case "pending":
				process.stdout.write(".");
				break;
			case "slow-down":
			case "unreachable":
				intervalMilliseconds += 5_000;
				break;
			case "expired":
				throw new Error("Code expired.");
			case "denied":
				throw new Error("Access denied.");
		}
	}

	throw new Error(
		answered
			? "Authorization timed out. Try un login again."
			: "Authorization timed out: Update Night did not answer. Check your connection, then try un login again.",
	);
};

const getDeviceCode = async (
	baseUrl: string,
	fetcher: Fetcher,
): Promise<DeviceCode> => {
	const url = new URL("/api/auth/device/code", baseUrl);
	let attempt = 0;

	while (true) {
		try {
			const response = await fetcher(url, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ client_id: CLIENT_ID }),
				signal: AbortSignal.timeout(15_000),
			});
			if (!response.ok) {
				throw new Error(
					"Could not start device authorization: " +
						response.status +
						" " +
						response.statusText,
				);
			}
			const body: unknown = await response.json();
			return parseDeviceCodeResponse(body);
		} catch (error) {
			if (!(error instanceof TypeError) || attempt >= 15) {
				throw error;
			}
			attempt += 1;
			process.stderr.write(
				`Waiting for server to be ready... (${attempt}/15)\n`,
			);
			await new Promise((resolve) => setTimeout(resolve, 2_000));
		}
	}
};

export const getVerificationUrl = (
	deviceCode: Pick<
		DeviceCode,
		"user_code" | "verification_uri" | "verification_uri_complete"
	>,
): URL => {
	let url: URL;
	try {
		url = parseBrowserUrl(
			deviceCode.verification_uri_complete ?? deviceCode.verification_uri,
		);
	} catch (error) {
		throw new Error(
			"Device authorization returned an insecure verification URL.",
			{ cause: error },
		);
	}
	if (!deviceCode.verification_uri_complete) {
		url.searchParams.set("user_code", deviceCode.user_code);
	}
	return url;
};

export const openExternalUrl = (target: string): void => {
	const url = parseBrowserUrl(target);
	const command =
		process.platform === "win32"
			? ["explorer.exe", url.href]
			: process.platform === "darwin"
				? ["open", url.href]
				: process.platform === "linux"
					? ["xdg-open", url.href]
					: null;
	if (!command) {
		throw new Error("Opening browser links is not supported on this platform.");
	}

	Bun.spawn(command, {
		stdin: "ignore",
		stdout: "ignore",
		stderr: "ignore",
	}).unref();
};

/**
 * Asks once whether the code is approved. A request that gets no usable answer
 * (no connection, a timeout, a server error, too many requests) says nothing
 * about the code, so it is "unreachable" and the login goes on asking.
 */
export const requestDeviceToken = async (
	baseUrl: string,
	deviceCode: string,
	fetcher: Fetcher,
): Promise<DeviceTokenStatus> => {
	let body: unknown;
	try {
		const response = await fetcher(new URL("/api/auth/device/token", baseUrl), {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				grant_type: "urn:ietf:params:oauth:grant-type:device_code",
				device_code: deviceCode,
				client_id: CLIENT_ID,
			}),
			signal: AbortSignal.timeout(15_000),
		});
		if (response.status === 429 || response.status >= 500) {
			return { status: "unreachable" };
		}
		body = await response.json();
	} catch {
		return { status: "unreachable" };
	}
	return parseDeviceTokenResponse(body);
};

export const deviceLogin = async (
	options: {
		readonly baseUrl?: string;
		readonly fetcher?: Fetcher;
		readonly saveConfig?: (config: Config) => Promise<void>;
		readonly sleep?: (milliseconds: number) => Promise<void>;
		readonly now?: () => number;
	} = {},
): Promise<void> => {
	const baseUrl = resolveApiBase(
		options.baseUrl !== undefined
			? { UPDATENIGHT_API_URL: options.baseUrl }
			: process.env,
	);
	const fetcher = options.fetcher ?? fetch;
	const saveConfig = options.saveConfig ?? configStore.save;
	const deviceCode = await getDeviceCode(baseUrl, fetcher);
	const verificationUrl = getVerificationUrl(deviceCode);

	process.stdout.write(
		`\n  Your code:    ${terminalText(deviceCode.user_code)}\n`,
	);
	process.stdout.write(
		`  Authorize at: ${terminalText(verificationUrl.href)}\n`,
	);
	process.stdout.write("\nOpening browser...\n");
	try {
		openExternalUrl(verificationUrl.href);
	} catch {
		process.stderr.write(
			"Open the authorization link above in your browser.\n",
		);
	}

	await runDevicePoll({
		expiresInSeconds: deviceCode.expires_in,
		intervalSeconds: deviceCode.interval ?? 5,
		poll: () => requestDeviceToken(baseUrl, deviceCode.device_code, fetcher),
		saveToken: (token) => saveConfig({ token }),
		sleep: options.sleep,
		now: options.now,
	});
	process.stdout.write("\nAuthorized! Run un to open the catalog.\n");
};
