import {
	afterAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	spyOn,
} from "bun:test";

// The whole API app as the server mounts it, with the auth server replaced by
// a stub. These tests cover the wiring that no route test sees: /auth/* goes
// to the auth server behind the checkout guard and without a session lookup,
// every other route gets the session of the request, and the guards of the
// billing and admin routes act on that session. No request here reaches a
// database: each one is answered by a guard or by input validation.

const SETTINGS = [
	"BETTER_AUTH_SECRET",
	"BETTER_AUTH_URL",
	"CORS_EXTENSION_ORIGINS",
	"CORS_ORIGIN",
	"DATABASE_URL",
	"POLAR_WEBHOOK_SECRET",
] as const;
const original = Object.fromEntries(
	SETTINGS.map((key) => [key, process.env[key]])
);
process.env.BETTER_AUTH_SECRET =
	"app-auth-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL = "https://api.updatenight.test";
process.env.CORS_ORIGIN = "https://app.updatenight.test";
process.env.DATABASE_URL =
	"mongodb://127.0.0.1:27018/updatenight-app-auth-tests";
delete process.env.CORS_EXTENSION_ORIGINS;
delete process.env.POLAR_WEBHOOK_SECRET;

interface SessionLike {
	user?: { email: string; id: string; role?: string } | null;
}
let currentSession: SessionLike | null = null;
const getSession = mock(async (_input: { headers: Headers }) => currentSession);
// Stands in for the auth server: it answers with what it was asked.
const authHandler = mock(async (request: Request) =>
	Response.json({
		handledBy: "auth",
		method: request.method,
		path: new URL(request.url).pathname,
		body: request.method === "POST" ? await request.text() : null,
	})
);
mock.module("@updatenight/auth", () => ({
	auth: { api: { getSession }, handler: authHandler },
}));

const { app } = await import("./index.ts");

const API = "https://api.updatenight.test";
const WEB_ORIGIN = "https://app.updatenight.test";

function post(
	path: string,
	body: unknown,
	headers: Record<string, string> = {}
) {
	return app.request(`${API}${path}`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			cookie: "session=opaque",
			origin: WEB_ORIGIN,
			...headers,
		},
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

const signedIn = (role = "user"): SessionLike => ({
	user: { id: "user-1", email: "ada@example.com", role },
});

beforeEach(() => {
	currentSession = null;
	getSession.mockClear();
	authHandler.mockClear();
});

afterAll(() => {
	for (const key of SETTINGS) {
		const value = original[key];
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

describe("auth server mount", () => {
	it("hands /auth/* to the auth server without a session lookup of its own", async () => {
		const response = await app.request(`${API}/auth/get-session`, {
			headers: { cookie: "session=opaque" },
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			handledBy: "auth",
			method: "GET",
			path: "/auth/get-session",
			body: null,
		});
		expect(authHandler).toHaveBeenCalledTimes(1);
		expect(getSession).not.toHaveBeenCalled();
	});

	it("takes out an address a caller names as already checked", async () => {
		await post(
			"/auth/sign-in/email",
			{ email: "ada@example.com" },
			{ "x-checked-visitor-address": "203.0.113.99" }
		);

		const [request] = authHandler.mock.calls[0] ?? [];
		expect(request?.headers.has("x-checked-visitor-address")).toBe(false);
	});

	it("passes a sign-in request on with its body intact", async () => {
		const credentials = {
			email: "ada@example.com",
			password: "not-a-real-one",
		};

		const response = await post("/auth/sign-in/email", credentials);

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			path: "/auth/sign-in/email",
			body: JSON.stringify(credentials),
		});
	});

	it("refuses a plugin checkout that names a product, a discount or metadata before the auth server sees it", async () => {
		for (const body of [
			{ products: ["any-product-of-the-organization"] },
			{ slug: "pro", discountId: "discount-of-my-choice" },
			{ slug: "pro", metadata: { type: "fast-track", userId: "someone-else" } },
			{ slug: "team" },
		]) {
			const response = await post("/auth/checkout", body);

			expect(response.status).toBe(400);
		}
		expect(authHandler).not.toHaveBeenCalled();
	});

	it("lets a checkout of a plan that is for sale through to the auth server", async () => {
		const response = await post("/auth/checkout", { slug: "pro" });

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			handledBy: "auth",
			path: "/auth/checkout",
			body: JSON.stringify({ slug: "pro" }),
		});
	});

	it("does not serve other methods on /auth/*", async () => {
		const response = await app.request(`${API}/auth/sign-out`, {
			method: "DELETE",
		});

		expect(response.status).toBe(404);
		expect(authHandler).not.toHaveBeenCalled();
	});
});

describe("session of a request", () => {
	it("is looked up once from the request's own headers", async () => {
		await app.request(`${API}/health`, {
			headers: {
				authorization: "Bearer opaque-token",
				cookie: "session=opaque",
			},
		});

		expect(getSession).toHaveBeenCalledTimes(1);
		const headers = getSession.mock.calls[0]?.[0].headers;
		expect(headers?.get("cookie")).toBe("session=opaque");
		expect(headers?.get("authorization")).toBe("Bearer opaque-token");
	});

	it("is what the billing guard acts on: 401 without one, through to validation with one", async () => {
		const anonymous = await post("/billing/checkout", { tier: "studio" });
		expect(anonymous.status).toBe(401);
		expect(await anonymous.json()).toEqual({ error: "Unauthorized" });

		currentSession = { user: null };
		expect((await post("/billing/checkout", { tier: "studio" })).status).toBe(
			401
		);

		// Signed in: the guard lets the request on, and the plan that is not for
		// sale is refused by the input check behind it.
		currentSession = signedIn();
		const refusedPlan = await post("/billing/checkout", { tier: "studio" });
		expect(refusedPlan.status).toBe(400);
		expect(await refusedPlan.json()).not.toEqual({ error: "Unauthorized" });
	});

	it("does not open a signed-in write to a request from another origin", async () => {
		currentSession = signedIn();

		const response = await post(
			"/billing/checkout",
			{ tier: "pro" },
			{ origin: "https://evil.example" }
		);

		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({ error: "Untrusted origin" });
	});

	it("is what the admin guard acts on: 401 without one, 403 for users and editors", async () => {
		expect((await app.request(`${API}/admin/events`)).status).toBe(401);

		for (const role of ["user", "editor", "owner"]) {
			currentSession = signedIn(role);
			const response = await app.request(`${API}/admin/events`);

			expect(response.status).toBe(403);
			expect(await response.json()).toEqual({ error: "Forbidden" });
		}
	});

	it("never counts as signed in when the lookup fails", async () => {
		// The app logs the error it answers 500 for; keep it out of the test log.
		const logged = spyOn(console, "error").mockImplementation(() => undefined);
		getSession.mockImplementationOnce(() =>
			Promise.reject(new Error("session store is down"))
		);

		const response = await post("/billing/checkout", { tier: "pro" });
		logged.mockRestore();

		expect(response.status).toBe(500);
	});
});

describe("the old waitlist signup", () => {
	// It took any address from anyone, with no confirmation and no limit.
	// Signing up is /newsletter/subscribe only (double opt-in, behind the
	// public switch); no route answers the old address any more.
	it("is gone: POST /waitlist answers 404, signed in or not", async () => {
		const body = { email: "made-up.reader@example.com", source: "home-hero" };
		for (const session of [null, signedIn(), signedIn("admin")]) {
			currentSession = session;
			const response = await post("/waitlist", body);
			expect(response.status).toBe(404);
			expect(await response.text()).not.toContain("ok");
		}
		expect((await app.request(`${API}/waitlist`)).status).toBe(404);
	});
});

describe("payment webhook", () => {
	it("needs no session and is refused for its signature, not for sign-in", async () => {
		const response = await app.request(`${API}/billing/webhook`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ type: "order.paid", data: {} }),
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: "Invalid signature" });
	});
});
