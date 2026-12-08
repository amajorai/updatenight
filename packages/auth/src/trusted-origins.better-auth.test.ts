import {
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	spyOn,
	test,
} from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createTrustedOrigins } from "./trusted-origins";

// The trusted origins of createTrustedOrigins inside the real better-auth
// server (in memory): the callback links of mails sent before the move to
// updatenight.com are accepted while LEGACY_WEB_ORIGIN_UNTIL is ahead, and
// refused once it has passed, by the same running server.

const API = "https://api.updatenight.test";
const OLD = "https://app.updatenight.com";
const NEW = "https://updatenight.com";
const SWITCH = new Date("2026-12-08T04:00:00.000Z");
const UNTIL = "2026-12-15T04:00:00Z";
const DAY = 24 * 60 * 60 * 1000;
const FOUND = 302;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;

function makeAuth(until: string | undefined) {
	return betterAuth({
		// better-auth skips the origin check when NODE_ENV is test, as it is
		// under bun test (dist/context/create-context.mjs line 211); the
		// server runs with it on.
		advanced: { disableOriginCheck: false },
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
		secret: "legacy-origin-test-secret-with-more-than-32-characters",
		trustedOrigins: createTrustedOrigins({
			CORS_ORIGIN: NEW,
			LEGACY_WEB_ORIGIN_UNTIL: until,
			NODE_ENV: "production",
		}),
	});
}

type Auth = ReturnType<typeof makeAuth>;

// The links of the three mails: verify the address (also the change of
// address), and reset the password. The token is not valid; only whether
// the callback URL passes the origin check matters here.
const mailLinks = (callback: string) => [
	`/verify-email?token=not-a-token&callbackURL=${encodeURIComponent(`${callback}/verified`)}`,
	`/reset-password/not-a-token?callbackURL=${encodeURIComponent(`${callback}/reset-password`)}`,
];

// What became of each mail link: "sent on" when better-auth redirected to
// the callback (with error=INVALID_TOKEN, as the token is not valid),
// "refused" when the origin check answered 403, else the status.
async function outcomes(auth: Auth, callback: string): Promise<string[]> {
	const answers = await Promise.all(
		mailLinks(callback).map((path) =>
			auth.handler(new Request(`${API}/api/auth${path}`))
		)
	);
	return answers.map((answer) => {
		if (answer.status === FORBIDDEN) {
			return "refused";
		}
		const location = answer.headers.get("location") ?? "";
		return answer.status === FOUND && location.startsWith(`${callback}/`)
			? "sent on"
			: String(answer.status);
	});
}

const refusedEverywhere = async (auth: Auth, callback: string) =>
	expect(await outcomes(auth, callback)).toEqual(["refused", "refused"]);
const acceptedEverywhere = async (auth: Auth, callback: string) =>
	expect(await outcomes(auth, callback)).toEqual(["sent on", "sent on"]);

// A cookie request from a page on the old address, as the CSRF check sees it.
const cookiePostFrom = (auth: Auth, origin: string) =>
	auth.handler(
		new Request(`${API}/api/auth/sign-in/email`, {
			body: JSON.stringify({ email: "a@example.test", password: "x" }),
			headers: {
				"content-type": "application/json",
				cookie: "better-auth.session_token=opaque",
				origin,
			},
			method: "POST",
		})
	);

beforeEach(() => {
	setSystemTime(SWITCH);
	spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
	setSystemTime();
});

describe("mail links on the old web address in better-auth", () => {
	test("are refused without the setting", async () => {
		const auth = makeAuth(undefined);
		await refusedEverywhere(auth, OLD);
		await acceptedEverywhere(auth, NEW);
	});

	test("are accepted within the window and refused after it, without a restart", async () => {
		const auth = makeAuth(UNTIL);
		await acceptedEverywhere(auth, OLD);
		await acceptedEverywhere(auth, NEW);

		setSystemTime(new Date(SWITCH.getTime() + 7 * DAY));
		await refusedEverywhere(auth, OLD);
		await acceptedEverywhere(auth, NEW);
	});

	test("never widen to another host, scheme or port within the window", async () => {
		const auth = makeAuth(UNTIL);
		for (const callback of [
			"http://app.updatenight.com",
			"https://app.updatenight.com:8443",
			"https://app.updatenight.com.evil.test",
			"https://evil.updatenight.com",
			"https://www.updatenight.com",
			"https://app.updatenight.com@evil.test",
			"https://evil.test",
		]) {
			await refusedEverywhere(auth, callback);
		}
	});

	test("let a cookie request from the old address pass the origin check only within the window", async () => {
		const auth = makeAuth(UNTIL);
		// Past the origin check, the unknown account is refused with 401.
		expect((await cookiePostFrom(auth, OLD)).status).toBe(UNAUTHORIZED);
		expect((await cookiePostFrom(auth, "https://evil.test")).status).toBe(
			FORBIDDEN
		);

		setSystemTime(new Date(SWITCH.getTime() + 7 * DAY));
		expect((await cookiePostFrom(auth, OLD)).status).toBe(FORBIDDEN);
	});
});
