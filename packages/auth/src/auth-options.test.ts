import { afterEach, describe, expect, it, mock } from "bun:test";

// The options createAuth gives the organization and device sign-in plugins,
// and the fields of an account that no request may set.
// Everything that would reach a database, Polar or a mail provider is
// replaced; the plugins hand back the options they were given. (The rest of
// createAuth is covered by index.test.ts.)

type Row = Record<string, unknown>;

let organizationOptions: Row | undefined;
let deviceOptions:
	| {
			validateClient?: (clientId: string) => boolean | Promise<boolean>;
			verificationUri?: string;
	  }
	| undefined;

mock.module("@updatenight/db", () => ({
	client: { db: () => ({}) },
	Subscription: { findOne: () => ({ lean: async () => null }) },
}));
// One object, so a test can set or clear TURNSTILE_SECRET_KEY before it
// calls createAuth.
const testEnv: Record<string, string | undefined> = {
	BETTER_AUTH_SECRET: "auth-test-secret-with-more-than-32-characters",
	BETTER_AUTH_URL: "https://api.updatenight.test",
	CORS_ORIGIN: "https://app.updatenight.test",
	NODE_ENV: "production",
	POLAR_ACCESS_TOKEN: "test-polar-token",
};
mock.module("@updatenight/env/server", () => ({ env: testEnv }));
mock.module("@polar-sh/sdk", () => ({
	Polar: class {
		checkouts = {};
		customers = {};
	},
}));
mock.module("@polar-sh/better-auth", () => ({
	checkout: () => () => ({}),
	polar: () => ({}),
	portal: () => () => ({}),
}));
mock.module("@better-auth/expo", () => ({ expo: () => ({}) }));
mock.module("better-auth", () => ({
	betterAuth: (options: Row) => ({ api: {}, options }),
}));
mock.module("better-auth/adapters/mongodb", () => ({
	mongodbAdapter: () => ({}),
}));
mock.module("better-auth/plugins", () => ({
	admin: () => ({}),
	bearer: () => ({}),
	deviceAuthorization: (options: typeof deviceOptions) => {
		deviceOptions = options;
		return {};
	},
	organization: (options: Row) => {
		organizationOptions = options;
		return {};
	},
	twoFactor: () => ({}),
	username: () => ({}),
}));
mock.module("@better-auth/passkey", () => ({ passkey: () => ({}) }));

const { createAuth } = await import("./index.ts");
const { parseUserInput } = await import("better-auth/db");

describe("createAuth plugin options", () => {
	it("needs a verified address to see, accept or reject an invitation", () => {
		createAuth();
		expect(organizationOptions?.requireEmailVerificationOnInvitation).toBe(
			true
		);
	});

	it("lets only the CLI, the browser extension and the MCP server start a device sign-in", async () => {
		createAuth();
		const validate = deviceOptions?.validateClient;
		if (!validate) {
			throw new Error("deviceAuthorization has no validateClient");
		}
		expect(await validate("updatenight-cli")).toBe(true);
		expect(await validate("updatenight-extension")).toBe(true);
		expect(await validate("updatenight-mcp")).toBe(true);
		for (const other of [
			"",
			"updatenight",
			"Updatenight-cli",
			"updatenight-cli ",
			"attacker-app",
		]) {
			expect(await validate(other)).toBe(false);
		}
		expect(deviceOptions?.verificationUri).toBe(
			"https://app.updatenight.test/device"
		);
	});
});

describe("createAuth account fields", () => {
	const options = () =>
		(createAuth() as unknown as { options: Row }).options as never;

	// The close of the welcome banner is written by the profile route for
	// the signed-in account only. POST /update-user and sign-up must not
	// take it from a request.
	it("lets no request set when the account closed the welcome banner", () => {
		for (const action of ["update", "create"] as const) {
			for (const value of [new Date(), "2026-12-07T00:00:00.000Z"]) {
				expect(() =>
					parseUserInput(options(), { welcomeClosedAt: value }, action)
				).toThrow("welcomeClosedAt is not allowed to be set");
			}
			// A null is dropped, so it cannot clear the field either.
			expect(
				parseUserInput(options(), { welcomeClosedAt: null }, action)
			).not.toHaveProperty("welcomeClosedAt");
		}
	});

	it("puts the close of the welcome banner in the session of the account", () => {
		const fields = (
			createAuth() as unknown as {
				options: { user: { additionalFields: Record<string, Row> } };
			}
		).options.user.additionalFields;
		expect(fields.welcomeClosedAt).toEqual({
			type: "date",
			required: false,
			input: false,
		});
		expect(fields.welcomeClosedAt?.returned).not.toBe(false);
	});
});

describe("createAuth captcha", () => {
	const pluginsOf = () =>
		(
			createAuth() as unknown as {
				options: {
					plugins: { id?: string; options?: Record<string, unknown> }[];
				};
			}
		).options.plugins;
	const captchaOf = () => pluginsOf().filter((p) => p.id === "captcha");

	afterEach(() => {
		testEnv.TURNSTILE_SECRET_KEY = undefined;
	});

	// Merging before the key is set in production must not lock anybody out.
	it("leaves the captcha plugin out while TURNSTILE_SECRET_KEY is not set", () => {
		testEnv.TURNSTILE_SECRET_KEY = undefined;
		expect(captchaOf()).toEqual([]);
		testEnv.TURNSTILE_SECRET_KEY = "   ";
		expect(captchaOf()).toEqual([]);
	});

	it("checks Turnstile on exactly the five password and email routes once the key is set", () => {
		testEnv.TURNSTILE_SECRET_KEY = "test-turnstile-secret";
		const found = captchaOf();
		expect(found).toHaveLength(1);
		expect(found[0]?.options?.provider).toBe("cloudflare-turnstile");
		expect(found[0]?.options?.secretKey).toBe("test-turnstile-secret");
		expect(found[0]?.options?.endpoints).toEqual([
			"/sign-up/email",
			"/sign-in/email",
			"/sign-in/username",
			"/request-password-reset",
			"/send-verification-email",
		]);
		expect(found[0]?.options?.allowedHostnames).toEqual([
			"updatenight.com",
			"app.updatenight.com",
		]);
	});
});
