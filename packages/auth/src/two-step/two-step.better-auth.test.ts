import { beforeEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { deviceAuthorization } from "better-auth/plugins";
import { hashCode } from "./confirm.ts";
import {
	markDeviceSession,
	twoStepAfterHook,
	twoStepBeforeHook,
} from "./hook.ts";
import { type MemoryTwoStep, memoryTwoStep } from "./memory-store.fixtures.ts";
import { twoStepPlugins } from "./plugins.ts";

// Setting up and using an authenticator app inside the real better-auth
// server (in memory), with the plugins and the hook createAuth gives it.

const API = "https://api.updatenight.test";
const WEB = "https://app.updatenight.test";
const LOGIN = { email: "ada@example.com", password: "first-password-123" };
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

type Row = Record<string, unknown>;

function makeServer(memory: MemoryTwoStep) {
	const db: Record<string, Row[]> = {
		account: [],
		deviceCode: [],
		passkey: [],
		session: [],
		twoFactor: [],
		user: [],
		verification: [],
	};
	const server = betterAuth({
		baseURL: API,
		database: memoryAdapter(db),
		databaseHooks: { session: { create: { before: markDeviceSession } } },
		emailAndPassword: { enabled: true },
		hooks: {
			after: twoStepAfterHook(() => memory.store),
			before: twoStepBeforeHook,
		},
		logger: { disabled: true },
		plugins: [
			deviceAuthorization({ verificationUri: `${WEB}/device` }),
			...twoStepPlugins(WEB),
		],
		secret: "two-step-test-secret-with-more-than-32-characters",
		session: {
			additionalFields: {
				viaDevice: { type: "boolean", required: false, input: false },
			},
		},
		trustedOrigins: [WEB],
	});
	return { db, server };
}

let memory: MemoryTwoStep;
let auth: ReturnType<typeof makeServer>;
beforeEach(() => {
	memory = memoryTwoStep();
	auth = makeServer(memory);
});

const cookieOf = (response: Response) =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");

const send = (path: string, cookie = "", body?: Row) =>
	auth.server.handler(
		new Request(`${API}/api/auth${path}`, {
			body: body && JSON.stringify(body),
			headers: { "content-type": "application/json", cookie, origin: WEB },
			method: body ? "POST" : "GET",
		})
	);

/** The code an authenticator app shows now for a set-up address. */
function codeOf(uri: string): string {
	const secret = new URL(uri).searchParams.get("secret") ?? "";
	const bits = [...secret]
		.map((letter) => BASE32.indexOf(letter).toString(2).padStart(5, "0"))
		.join("");
	const key = Buffer.from(
		(bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2))
	);
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
	const digest = createHmac("sha1", key).update(counter).digest();
	const offset = (digest.at(-1) ?? 0) % 16;
	const number = digest.readUInt32BE(offset) % 2 ** 31;
	return String(number % 1_000_000).padStart(6, "0");
}

async function signUp(): Promise<string> {
	return cookieOf(await send("/sign-up/email", "", { ...LOGIN, name: "Ada" }));
}

/** An account with an authenticator app, and the session that set it up. */
async function withApp() {
	const started = await send("/two-factor/enable", await signUp(), {
		password: LOGIN.password,
	}).then(async (response) => ({
		answer: (await response.json()) as {
			backupCodes: string[];
			totpURI: string;
		},
		cookie: cookieOf(response),
	}));
	const signedIn = await send("/sign-in/email", "", LOGIN);
	const code = codeOf(started.answer.totpURI);
	const verified = await send("/two-factor/verify-totp", cookieOf(signedIn), {
		code,
	});
	return { ...started.answer, code, cookie: cookieOf(verified), verified };
}

const sessionOf = async (cookie: string) =>
	(await auth.server.api.getSession({ headers: new Headers({ cookie }) }))
		?.session.id;

describe("an authenticator app", () => {
	test("is on after the first right code, and that session counts as confirmed", async () => {
		const { cookie, verified } = await withApp();
		expect(verified.status).toBe(200);
		expect(auth.db.user?.[0]?.twoFactorEnabled).toBe(true);
		const session = await sessionOf(cookie);
		expect(session).toBeString();
		expect([...memory.proofs.keys()]).toEqual([session as string]);
		expect(memory.audits.map((line) => line.action)).toEqual([
			"two_step.app_verified",
		]);
	});

	test("leaves no code of the set-up to use again", async () => {
		const { code } = await withApp();
		const userId = auth.db.user?.[0]?.id as string;
		expect([...memory.usedCodes]).toEqual([hashCode(userId, code)]);
	});

	test("is asked for at the next sign-in with a password", async () => {
		const { totpURI } = await withApp();
		const first = await send("/sign-in/email", "", LOGIN);
		expect(await first.json()).toMatchObject({ twoFactorRedirect: true });
		expect(await sessionOf(cookieOf(first))).toBeUndefined();

		const wrong = await send("/two-factor/verify-totp", cookieOf(first), {
			code: "000000",
		});
		expect(wrong.ok).toBe(false);
		expect(memory.proofs.size).toBe(1);

		const right = await send("/two-factor/verify-totp", cookieOf(first), {
			code: codeOf(totpURI),
		});
		expect(right.status).toBe(200);
		const session = await sessionOf(cookieOf(right));
		expect(memory.proofs.has(session as string)).toBe(true);
	});

	test("can be replaced by a recovery code at sign-in, once", async () => {
		const { backupCodes } = await withApp();
		const attempt = async () => {
			const first = await send("/sign-in/email", "", LOGIN);
			return send("/two-factor/verify-backup-code", cookieOf(first), {
				code: backupCodes[0],
			});
		};
		expect((await attempt()).status).toBe(200);
		expect(memory.audits.at(-1)?.action).toBe("two_step.recovery_code_used");
		expect((await attempt()).ok).toBe(false);
	});
});

describe("the checks behind the confirm dialog", () => {
	test("take a code for a session that stays the same", async () => {
		const { cookie, totpURI } = await withApp();
		const headers = new Headers({ cookie });
		const sessions = auth.db.session?.length;
		await auth.server.api.verifyTOTP({
			body: { code: codeOf(totpURI) },
			headers,
		});
		expect(auth.db.session?.length).toBe(sessions as number);
		expect(
			auth.server.api.verifyTOTP({ body: { code: "000000" }, headers })
		).rejects.toMatchObject({ statusCode: 401 });
	});

	test("spend a recovery code and count the ones left", async () => {
		const { backupCodes, cookie } = await withApp();
		const headers = new Headers({ cookie });
		const userId = auth.db.user?.[0]?.id as string;
		const spend = () =>
			auth.server.api.verifyBackupCode({
				body: { code: backupCodes[1] ?? "", disableSession: true },
				headers,
			});
		await spend();
		const left = await auth.server.api.viewBackupCodes({ body: { userId } });
		expect(left.backupCodes).toHaveLength(backupCodes.length - 1);
		expect(spend()).rejects.toThrow();
	});
});

describe("a passkey", () => {
	test("belongs to the web address and needs the person, not only the device", async () => {
		const response = await send(
			"/passkey/generate-register-options",
			await signUp()
		);
		expect(await response.json()).toMatchObject({
			authenticatorSelection: { userVerification: "required" },
			rp: { id: "app.updatenight.test", name: "Update Night" },
		});
	});

	test("cannot be added with a new session as the answer", async () => {
		const cookie = await signUp();
		const sessions = auth.db.session?.length;
		const response = await send("/passkey/verify-registration", cookie, {
			createSession: true,
			response: {},
		});
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({
			message: "Adding a passkey does not sign in",
		});
		expect(auth.db.session?.length).toBe(sessions as number);
	});
});

describe("a session made for a device code", () => {
	test("says so, and one of a sign-in does not", async () => {
		const cookie = await signUp();
		expect(auth.db.session?.[0]?.viaDevice).not.toBe(true);

		const started = await send("/device/code", "", { client_id: "cli" });
		const codes = (await started.json()) as {
			device_code: string;
			user_code: string;
		};
		await send(`/device?user_code=${codes.user_code}`, cookie);
		const approved = await send("/device/approve", cookie, {
			userCode: codes.user_code,
		});
		expect(approved.status).toBe(200);
		const token = await send("/device/token", "", {
			client_id: "cli",
			device_code: codes.device_code,
			grant_type: "urn:ietf:params:oauth:grant-type:device_code",
		});
		expect(token.status).toBe(200);
		expect(auth.db.session).toHaveLength(2);
		expect(auth.db.session?.[1]?.viaDevice).toBe(true);
	});
});
