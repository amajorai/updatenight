import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { username } from "better-auth/plugins";
import { CAPTCHA_ENDPOINTS, CAPTCHA_HEADER, captchaPlugins } from "./captcha";

// captchaPlugins inside the real better-auth server (in memory): with a
// Turnstile secret, the five password and email routes need a token that Cloudflare's
// siteverify accepts; without one, nothing changes. Cloudflare is replaced
// by a stub of fetch, so no request leaves the test.

const API = "https://api.updatenight.test";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TEST_SECRET = "test-turnstile-secret";
const TOKEN = "test-turnstile-token";

function makeAuth(secretKey: string | undefined) {
	return betterAuth({
		baseURL: API,
		database: memoryAdapter({
			account: [],
			session: [],
			user: [],
			verification: [],
		}),
		emailAndPassword: {
			enabled: true,
			sendResetPassword: async () => undefined,
		},
		emailVerification: { sendVerificationEmail: async () => undefined },
		logger: { disabled: true },
		// username() as in createAuth: /sign-in/username is a password route too.
		plugins: [username(), ...captchaPlugins(secretKey)],
		secret: "captcha-test-secret-with-more-than-32-characters",
	});
}

type Auth = ReturnType<typeof makeAuth>;

const BODIES: Record<(typeof CAPTCHA_ENDPOINTS)[number], object> = {
	"/sign-up/email": {
		email: "new@example.test",
		name: "New Reader",
		password: "a-long-password",
	},
	"/sign-in/email": { email: "nobody@example.test", password: "wrong-pass" },
	"/sign-in/username": { password: "wrong-pass", username: "nobody" },
	"/request-password-reset": { email: "nobody@example.test" },
	"/send-verification-email": { email: "nobody@example.test" },
};

function post(
	auth: Auth,
	path: string,
	body: object,
	token?: string
): Promise<Response> {
	return auth.handler(
		new Request(`${API}/api/auth${path}`, {
			body: JSON.stringify(body),
			headers: {
				"content-type": "application/json",
				origin: API,
				...(token ? { [CAPTCHA_HEADER]: token } : {}),
			},
			method: "POST",
		})
	);
}

/** Answers siteverify with `success`, and records what was sent to it. */
function stubSiteverify(success: boolean, hostname = "updatenight.com") {
	const sent: { url: string; body: Record<string, unknown> }[] = [];
	const spy = spyOn(globalThis, "fetch").mockImplementation(((
		input: RequestInfo | URL,
		init?: RequestInit
	) => {
		const url = input instanceof Request ? input.url : String(input);
		sent.push({ body: JSON.parse(String(init?.body ?? "{}")), url });
		return Promise.resolve(
			Response.json({
				success,
				...(success ? { hostname } : {}),
				"error-codes": success ? [] : ["invalid-input-response"],
			})
		);
	}) as typeof fetch);
	return { sent, spy };
}

let restore: (() => void) | undefined;
afterEach(() => {
	restore?.();
	restore = undefined;
});

describe("captchaPlugins", () => {
	test("is empty without a secret key, so merging before the key is set changes nothing", () => {
		expect(captchaPlugins(undefined)).toEqual([]);
		expect(captchaPlugins("")).toEqual([]);
		expect(captchaPlugins("  ")).toEqual([]);
	});

	test("is one Turnstile check on the five routes, for our hostnames only, with a key", () => {
		const plugins = captchaPlugins(` ${TEST_SECRET} `);
		expect(plugins).toHaveLength(1);
		expect(plugins[0]?.id).toBe("captcha");
		expect(plugins[0]?.options).toEqual({
			endpoints: [
				"/sign-up/email",
				"/sign-in/email",
				"/sign-in/username",
				"/request-password-reset",
				"/send-verification-email",
			],
			allowedHostnames: ["updatenight.com", "app.updatenight.com"],
			provider: "cloudflare-turnstile",
			secretKey: TEST_SECRET,
		});
	});

	test("leaves the hostname check off for Cloudflare's test secrets", () => {
		const plugins = captchaPlugins("1x0000000000000000000000000000000AA");
		expect(plugins[0]?.options).not.toHaveProperty("allowedHostnames");
	});
});

describe("Turnstile in the auth server", () => {
	test("each of the five routes refuses a request without a token", async () => {
		const { sent, spy } = stubSiteverify(true);
		restore = () => spy.mockRestore();
		const auth = makeAuth(TEST_SECRET);
		for (const path of CAPTCHA_ENDPOINTS) {
			const answer = await post(auth, path, BODIES[path]);
			expect({ path, status: answer.status }).toEqual({ path, status: 400 });
			expect(((await answer.json()) as { code?: string }).code).toBe(
				"MISSING_RESPONSE"
			);
		}
		expect(sent).toEqual([]);
	});

	test("a token Cloudflare refuses is answered 403", async () => {
		const { sent, spy } = stubSiteverify(false);
		restore = () => spy.mockRestore();
		const auth = makeAuth(TEST_SECRET);
		const answer = await post(
			auth,
			"/sign-in/email",
			BODIES["/sign-in/email"],
			TOKEN
		);
		expect(answer.status).toBe(403);
		expect(((await answer.json()) as { code?: string }).code).toBe(
			"VERIFICATION_FAILED"
		);
		expect(sent).toHaveLength(1);
		expect(sent[0]?.url).toBe(SITEVERIFY);
		expect(sent[0]?.body.response).toBe(TOKEN);
		expect(sent[0]?.body.secret).toBe(TEST_SECRET);
	});

	test("a token Cloudflare accepts lets the request through", async () => {
		const { sent, spy } = stubSiteverify(true);
		restore = () => spy.mockRestore();
		const auth = makeAuth(TEST_SECRET);
		const answer = await post(
			auth,
			"/sign-in/email",
			BODIES["/sign-in/email"],
			TOKEN
		);
		// Past the check, better-auth answers as always: no such account.
		expect(answer.status).toBe(401);
		expect(((await answer.json()) as { code?: string }).code).toBe(
			"INVALID_EMAIL_OR_PASSWORD"
		);
		expect(sent).toHaveLength(1);
	});

	test("a token Cloudflare accepts lets username sign-in through too", async () => {
		const { sent, spy } = stubSiteverify(true);
		restore = () => spy.mockRestore();
		const auth = makeAuth(TEST_SECRET);
		const answer = await post(
			auth,
			"/sign-in/username",
			BODIES["/sign-in/username"],
			TOKEN
		);
		// Past the check, better-auth answers as always: no such account.
		expect(answer.status).toBe(401);
		expect(sent).toHaveLength(1);
	});

	test("a token solved on another hostname is answered 403", async () => {
		const { sent, spy } = stubSiteverify(true, "evil.example");
		restore = () => spy.mockRestore();
		const auth = makeAuth(TEST_SECRET);
		const answer = await post(
			auth,
			"/sign-in/email",
			BODIES["/sign-in/email"],
			TOKEN
		);
		expect(answer.status).toBe(403);
		expect(((await answer.json()) as { code?: string }).code).toBe(
			"VERIFICATION_FAILED"
		);
		expect(sent).toHaveLength(1);
	});

	test("other routes need no token", async () => {
		const { sent, spy } = stubSiteverify(false);
		restore = () => spy.mockRestore();
		const auth = makeAuth(TEST_SECRET);
		const session = await auth.handler(
			new Request(`${API}/api/auth/get-session`)
		);
		expect(session.status).toBe(200);
		expect(sent).toEqual([]);
	});

	test("without a key the five routes work as before and Cloudflare is never asked", async () => {
		const { sent, spy } = stubSiteverify(false);
		restore = () => spy.mockRestore();
		const auth = makeAuth(undefined);
		const answer = await post(auth, "/sign-in/email", BODIES["/sign-in/email"]);
		expect(answer.status).toBe(401);
		const reset = await post(
			auth,
			"/request-password-reset",
			BODIES["/request-password-reset"]
		);
		expect(reset.status).toBe(200);
		expect(sent).toEqual([]);
	});
});
