import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { saveSessionProof } from "@updatenight/auth/two-step/confirm";
import {
	type MemoryTwoStep,
	memoryTwoStep,
} from "@updatenight/auth/two-step/memory-store.fixtures";
import type { TwoStepStore } from "@updatenight/auth/two-step/store";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import {
	TWO_STEP_CONFIRM,
	TWO_STEP_SETUP,
	TWO_STEP_SIGN_IN_AGAIN,
} from "@updatenight/config/two-step";

// The two-step rule over the whole API app as the server mounts it, with the
// auth server and the stored two-step rows replaced: every admin route asks,
// the admin routes of the auth server too, and an answer opens them.

const saved = savedEnv(
	"BETTER_AUTH_SECRET",
	"BETTER_AUTH_URL",
	"CORS_ORIGIN",
	"DATABASE_URL",
	"TREG_TOKEN_ENCRYPTION_KEY"
);
const API = "https://api.updatenight.test";
const WEB = "https://app.updatenight.test";
process.env.BETTER_AUTH_SECRET =
	"app-two-step-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL = API;
process.env.CORS_ORIGIN = WEB;
process.env.DATABASE_URL = "mongodb://127.0.0.1:27018/updatenight-two-step";
// Without it the Socials routes answer 404 to everybody, before any check.
process.env.TREG_TOKEN_ENCRYPTION_KEY = "e".repeat(48);

interface SessionLike {
	session: {
		createdAt: Date;
		id: string;
		impersonatedBy?: string;
		viaDevice?: boolean;
	};
	user: { email: string; id: string; role: string; twoFactorEnabled: boolean };
}

let memory: MemoryTwoStep = memoryTwoStep();
let session: SessionLike | null = null;
const authHandler = mock(async (_request: Request) =>
	Response.json({ handledBy: "auth" })
);
const RIGHT = "123456";
const verifyTOTP = mock(({ body }: { body: { code: string } }) =>
	body.code === RIGHT
		? Promise.resolve({})
		: Promise.reject(Object.assign(new Error("wrong"), { statusCode: 401 }))
);
mock.module("@updatenight/auth", () => ({
	auth: {
		$context: Promise.resolve({
			internalAdapter: { findAccounts: async () => [] },
		}),
		api: {
			getSession: async () => session,
			verifyTOTP,
			viewBackupCodes: async () => ({ backupCodes: ["a", "b"], status: true }),
		},
		handler: authHandler,
	},
}));
// Read per call, so each test has its own rows.
mock.module("@updatenight/auth/two-step/store", () => ({
	mongoTwoStepStore: () =>
		new Proxy({} as TwoStepStore, {
			get: (_target, key) => memory.store[key as keyof TwoStepStore],
		}),
}));

const { app } = await import("./index.ts");
const { ALWAYS, CRITICAL_READS, ROUTINE, adminAction } = await import(
	"./lib/admin-actions.ts"
);

const USER_ID = "0000000000000000000000a1";

function signIn(
	role: string,
	twoFactorEnabled = false,
	made: Partial<SessionLike["session"]> = {}
) {
	session = {
		session: { createdAt: new Date(), id: "session-1", ...made },
		user: {
			email: "ada@example.com",
			id: USER_ID,
			role,
			twoFactorEnabled,
		},
	};
}

const call = (method: string, path: string, body?: unknown) =>
	Promise.resolve(
		app.request(`${API}${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: {
				"Content-Type": "application/json",
				cookie: "session=x",
				origin: WEB,
			},
			method,
		})
	);

// The rule of a parameter may hold braces itself: ":id{[a-f\d]{24}}".
const PARAMETER = /:\w+(?:\{.*?\}(?=\/|$))?/g;
const ADMIN_PATH = /^\/(?:admin|tool-requests\/admin)\//;
const ROUTES = [
	...new Map(
		app.routes
			.filter((route) => route.method !== "ALL")
			.map(({ method, path }) => {
				const plain = path.replace(PARAMETER, ":x");
				return [`${method} ${plain}`, { method, path: plain }] as const;
			})
	).values(),
];

beforeEach(() => {
	memory = memoryTwoStep();
	memory.policy = { enforceAt: new Date(0), noticeUserIds: [] };
	authHandler.mockClear();
	session = null;
});
afterAll(saved.restore);

describe("the list of admin actions", () => {
	it("names only routes that exist", () => {
		const known = new Set(
			ROUTES.map(({ method, path }) => `${method} ${path}`)
		);
		for (const pattern of [...ROUTINE, ...ALWAYS, ...CRITICAL_READS]) {
			// The auth server keeps its own routes.
			if (!pattern.includes(" /auth/")) {
				expect(known).toContain(pattern.replace(PARAMETER, ":x"));
			}
		}
	});

	it("asks again for publishing, mail, bulk work, exports and anything new", () => {
		for (const [method, path] of [
			["POST", "/admin/users/bulk-delete"],
			["DELETE", "/admin/users/u1"],
			["GET", "/admin/newsletter/subscribers.csv"],
			["POST", "/admin/a-route-made-tomorrow"],
			["POST", "/auth/admin/remove-user"],
		] as const) {
			expect(adminAction(method, path).level).toBe("critical");
		}
		expect(adminAction("GET", "/api/admin/users").level).toBe("routine");
		expect(adminAction("PATCH", "/admin/users/u1/role").level).toBe("always");
	});
});

describe("admin routes", () => {
	const adminRoutes = ROUTES.filter(({ path }) => ADMIN_PATH.test(path));

	it("all refuse an admin without a method", async () => {
		signIn("admin");
		expect(adminRoutes.length).toBeGreaterThan(50);
		const open: string[] = [];
		for (const { method, path } of adminRoutes) {
			const response = await call(method, path.replaceAll(":x", "x"));
			const answer = (await response.json().catch(() => null)) as {
				code?: string;
			} | null;
			// Mail that is not set up answers 503 to everybody.
			const absent = path.startsWith("/admin/mail") && response.status === 503;
			if (answer?.code !== TWO_STEP_SETUP && !absent) {
				open.push(`${method} ${path} ${response.status}`);
			}
		}
		expect(open).toEqual([]);
	});
});

describe("the routes of the auth server", () => {
	it("ask an admin before a role change, each time", async () => {
		signIn("admin", true);
		const setRole = () =>
			call("POST", "/auth/admin/set-role", { role: "user" });
		const refusal = await setRole();
		expect(refusal.status).toBe(403);
		const { action, code } = (await refusal.json()) as {
			action: string;
			code: string;
		};
		expect(code).toBe(TWO_STEP_CONFIRM);
		expect(authHandler).not.toHaveBeenCalled();

		const confirmed = await call("POST", "/two-step/confirm", {
			action,
			code: RIGHT,
			method: "app",
		});
		expect(confirmed.status).toBe(200);
		expect((await setRole()).status).toBe(200);
		expect((await setRole()).status).toBe(403);
	});

	it("take the answer for a role change for that account and role only", async () => {
		signIn("admin", true);
		const setRole = (userId: string, role: string) =>
			call("POST", "/auth/admin/set-role", { role, userId });
		const { action } = (await (await setRole("u2", "editor")).json()) as {
			action: string;
		};
		await call("POST", "/two-step/confirm", {
			action,
			code: RIGHT,
			method: "app",
		});
		expect((await setRole("u3", "editor")).status).toBe(403);
		expect((await setRole("u2", "admin")).status).toBe(403);
		expect((await setRole("u2", "editor")).status).toBe(200);
	});

	it("cannot be reached past the guard with another spelling", async () => {
		signIn("admin", true);
		for (const path of [
			"/auth//admin/set-role",
			"/auth/admin/set-role/",
			"/auth/%61dmin/set-role",
			"/auth/Admin/set-role",
		]) {
			expect((await call("POST", path, {})).status).toBe(403);
		}
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("keep the secret of the app and codes without a limit closed", async () => {
		signIn("user", true);
		expect(
			(await call("POST", "/auth/two-factor/get-totp-uri", {})).status
		).toBe(404);
		// An account is deleted through the admin routes of the API only: they
		// check it first and say why it is still there.
		expect(
			(await call("POST", "/auth/admin/remove-user", { userId: "u1" })).status
		).toBe(404);
		expect(
			(await call("POST", "/auth/two-factor/verify-totp", {})).status
		).toBe(403);
		expect(
			(await call("POST", "/auth/passkey/delete-passkey", {})).status
		).toBe(403);
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("stay open for a sign-in, and for people who are not staff", async () => {
		expect(
			(await call("POST", "/auth/two-factor/verify-totp", {})).status
		).toBe(200);
		signIn("user");
		for (const path of [
			"/auth/two-factor/verify-totp",
			"/auth/two-factor/enable",
			"/auth/sign-out",
			"/auth/update-user",
		]) {
			expect((await call("POST", path, {})).status).toBe(200);
		}
	});
});

describe("adding a sign-in method", () => {
	const OPTIONS = "/auth/passkey/generate-register-options";
	const ADD_PASSKEY = "/auth/passkey/verify-registration";
	const ADD_APP = "/auth/two-factor/enable";
	const APP_CODE = "/auth/two-factor/verify-totp";
	const confirmed = (action?: string) =>
		saveSessionProof(
			memory.store,
			{ id: "session-1", userId: USER_ID },
			action
		);

	it("asks every time, for each of the two requests of one passkey", async () => {
		signIn("user", true);
		await confirmed();
		const refusal = await call("GET", OPTIONS);
		expect(refusal.status).toBe(403);
		expect((await call("POST", ADD_PASSKEY, {})).status).toBe(403);
		const { action } = (await refusal.json()) as { action: string };

		await confirmed(action);
		expect((await call("GET", OPTIONS)).status).toBe(200);
		expect((await call("POST", ADD_PASSKEY, {})).status).toBe(200);
		expect((await call("POST", ADD_PASSKEY, {})).status).toBe(403);
		expect((await call("GET", OPTIONS)).status).toBe(403);
	});

	it("asks before new recovery codes, right after another answer too", async () => {
		signIn("user", true);
		await confirmed();
		const refusal = await call("POST", "/two-step/recovery-codes", {});
		expect(refusal.status).toBe(403);
		expect(await refusal.json()).toMatchObject({
			action: "POST /two-step/recovery-codes",
			code: TWO_STEP_CONFIRM,
		});
	});

	it("lets an account with a passkey add an app after one answer", async () => {
		signIn("user");
		memory.passkeys.set(USER_ID, 1);
		await confirmed();
		expect((await call("POST", ADD_APP, {})).status).toBe(403);
		expect((await call("POST", APP_CODE, {})).status).toBe(403);
		await confirmed(`POST ${ADD_APP}`);
		expect((await call("POST", ADD_APP, {})).status).toBe(200);
		// The second one is the code typed again.
		expect((await call("POST", APP_CODE, {})).status).toBe(200);
		expect((await call("POST", APP_CODE, {})).status).toBe(200);
	});

	it("needs a real sign-in of the last 30 minutes for the first one", async () => {
		const old = new Date(Date.now() - 31 * 60_000);
		for (const made of [
			{ createdAt: old },
			{ viaDevice: true },
			{ impersonatedBy: "0000000000000000000000a2" },
		]) {
			signIn("user", false, made);
			for (const [method, path] of [
				["GET", OPTIONS],
				["POST", ADD_PASSKEY],
				["POST", ADD_APP],
				["POST", APP_CODE],
			] as const) {
				const body = method === "POST" ? {} : undefined;
				const response = await call(method, path, body);
				expect(response.status).toBe(403);
				expect(await response.json()).toMatchObject({
					code: TWO_STEP_SIGN_IN_AGAIN,
				});
			}
		}
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("stops after five codes for a new app", async () => {
		signIn("user");
		for (let tries = 0; tries < 5; tries += 1) {
			expect((await call("POST", APP_CODE, {})).status).toBe(200);
		}
		expect((await call("POST", APP_CODE, {})).status).toBe(403);
	});
});

describe("the second step of an account", () => {
	it("is only for somebody who is signed in", async () => {
		expect((await call("GET", "/two-step")).status).toBe(401);
		expect((await call("POST", "/two-step/confirm", {})).status).toBe(401);
	});

	it("says where the account stands", async () => {
		signIn("admin", true);
		expect(await (await call("GET", "/two-step")).json()).toMatchObject({
			methods: ["app", "recovery"],
			needsPassword: false,
			recoveryCodesLeft: 2,
			state: "confirm",
		});
	});

	it("pauses after five wrong codes", async () => {
		signIn("admin", true);
		const wrong = () =>
			call("POST", "/two-step/confirm", { code: "000000", method: "app" });
		for (let tries = 0; tries < 5; tries += 1) {
			expect((await wrong()).status).toBe(400);
		}
		expect((await wrong()).status).toBe(429);
	});

	it("takes no method the account does not have", async () => {
		signIn("admin");
		for (const method of ["app", "passkey", "recovery"]) {
			const response = await call("POST", "/two-step/confirm", {
				code: RIGHT,
				method,
				response: {},
			});
			expect(response.status).toBe(400);
		}
		expect(memory.proofs.size).toBe(0);
	});
});
