// Signs in on the real login page with the web app and the auth server on two
// hosts laid out as in production (app. and api.app.), then opens every
// signed-in page and reloads it. A page that sends the member back to /login
// fails the test, so the 9 Dec 2026 login loop (a session cookie only the API
// host could read) fails again if it ever comes back.
//
// The session is real: sign in, the session cookie and get-session come from a
// Better Auth server with the production cookie settings of packages/auth
// (sessionCookieDomain and the cookie attributes of index.ts). Everything else
// the pages load comes from the mock API of the admin workflow tests.
//
// Run: node --test --test-force-exit apps/web/e2e/signed-in-pages.browser.mjs
// (Node 24 or newer: it imports the TypeScript cookie settings directly.)

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { after, before, describe, it } from "node:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { chromium } from "playwright";
// This process probes the web app by its name too.
import "./localhost-dns.preload.mjs";
import { sessionCookieDomain } from "../../../packages/auth/src/cookie-domain.ts";
import { nextBin, webRoot } from "./admin-workflows.constants.mjs";
import { handleAdminMockApi } from "./admin-workflows.mock-admin-people.mjs";
import { mockSession, sendJson } from "./admin-workflows.mock-core.mjs";
import { resetMockState } from "./admin-workflows.mock-events.mjs";
import { handlePublicMockApi } from "./admin-workflows.mock-public.mjs";
import { state } from "./admin-workflows.state.mjs";

// A browser treats *.localhost as a secure origin, so the production cookie
// (Secure, SameSite=None, scoped to the web app's host) is set and sent just
// as on app.updatenight.com. The browser maps the names to this machine with
// a resolver rule, the Next server with localhost-dns.preload.mjs, and
// next.config.ts lets this domain load the dev server's scripts.
const DOMAIN = "updatenight-e2e.localhost";
const DNS_PRELOAD = new URL("./localhost-dns.preload.mjs", import.meta.url)
	.href;
const LEADING_DOT = /^\./;
const MEMBER = {
	email: "member@example.test",
	name: "Signed In Member",
	password: "e2e-member-password-1",
};

// Every page that checks the session on the server and sends a signed-out
// visitor to /login (getServerSession in apps/web/app).
const SIGNED_IN_PAGES = [
	"/profile",
	"/account",
	"/account/referrals",
	"/account/requests",
	"/library",
	"/portfolio",
	"/settings/organizations",
	"/admin",
];

// The auth routes the real Better Auth server answers. get-session is checked
// by it too, then answered in the mock's shape (username, role) so the pages
// get the profile the other mocks expect.
const REAL_AUTH_PATHS = new Set([
	"/api/auth/sign-in/email",
	"/api/auth/sign-out",
]);
const GET_SESSION_PATH = "/api/auth/get-session";

let apiUrl;
let webUrl;
let auth;
let apiServer;
let nextProcess;
let browser;
let nextOutput = "";

async function freePort() {
	const server = createServer();
	return await new Promise((resolvePort, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			server.close(() =>
				typeof address === "object" && address
					? resolvePort(address.port)
					: reject(new Error("No free port"))
			);
		});
	});
}

function corsHeaders(request) {
	return {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Headers":
			request.headers["access-control-request-headers"] ?? "content-type",
		"Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
		"Access-Control-Allow-Origin": request.headers.origin ?? webUrl,
		Vary: "Origin",
	};
}

async function readBody(request) {
	const chunks = [];
	for await (const chunk of request) {
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

function fetchRequest(request, url, body) {
	const headers = new Headers();
	for (const [name, value] of Object.entries(request.headers)) {
		if (value !== undefined) {
			headers.set(name, Array.isArray(value) ? value.join(", ") : value);
		}
	}
	const hasBody = !["GET", "HEAD"].includes(request.method ?? "GET");
	return new Request(url, {
		body: hasBody ? body : undefined,
		headers,
		method: request.method,
	});
}

async function sendFetchResponse(request, response, answer) {
	const headers = { ...corsHeaders(request) };
	for (const [name, value] of answer.headers) {
		if (name !== "set-cookie") {
			headers[name] = value;
		}
	}
	const cookies = answer.headers.getSetCookie();
	if (cookies.length > 0) {
		headers["Set-Cookie"] = cookies;
	}
	response.writeHead(answer.status, headers);
	response.end(Buffer.from(await answer.arrayBuffer()));
}

// The real session of a request, or null. Only the cookie the browser sent
// counts, exactly as on the production API.
async function realSession(request) {
	return await auth.api.getSession({
		headers: new Headers({ cookie: request.headers.cookie ?? "" }),
	});
}

async function handleApi(request, response) {
	const url = new URL(request.url ?? "/", apiUrl);
	state.apiCalls.push(`${request.method} ${url.pathname}${url.search}`);
	if (request.method === "OPTIONS") {
		response.writeHead(204, corsHeaders(request));
		response.end();
		return;
	}
	if (REAL_AUTH_PATHS.has(url.pathname)) {
		const body = await readBody(request);
		const answer = await auth.handler(fetchRequest(request, url, body));
		await sendFetchResponse(request, response, answer);
		return;
	}
	const session = await realSession(request);
	// The other mocks read the role from this cookie; only a real session
	// gets it, so a request without the session cookie stays signed out.
	request.headers.cookie = session ? "e2e-role=admin" : "";
	if (url.pathname === GET_SESSION_PATH) {
		const answer = mockSession(request);
		if (answer && session) {
			answer.user.email = session.user.email;
			answer.user.name = session.user.name;
		}
		sendJson(request, response, answer);
		return;
	}
	if (await handlePublicMockApi(request, response, url)) {
		return;
	}
	if (await handleAdminMockApi(request, response, url)) {
		return;
	}
	sendJson(
		request,
		response,
		{ error: `Unhandled mock endpoint: ${request.method} ${url.pathname}` },
		404
	);
}

async function waitForNext() {
	const deadline = Date.now() + 90_000;
	let lastError = "No response yet";
	while (Date.now() < deadline) {
		if (nextProcess.exitCode !== null) {
			throw new Error(
				`Next exited with ${nextProcess.exitCode}.\n${nextOutput}`
			);
		}
		try {
			const answer = await fetch(`${webUrl}/favicon.ico`, {
				signal: AbortSignal.timeout(2000),
			});
			if (answer.status < 500) {
				return;
			}
			lastError = `HTTP ${answer.status}`;
		} catch (error) {
			lastError = error instanceof Error ? error.message : String(error);
		}
		await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
	}
	throw new Error(
		`Next failed its readiness probe: ${lastError}.\n${nextOutput}`
	);
}

async function startFixture() {
	resetMockState();
	const apiPort = await freePort();
	const webPort = await freePort();
	// As in production: the auth server under the web app's host
	// (api.app.updatenight.com for app.updatenight.com).
	apiUrl = `http://api.app.${DOMAIN}:${apiPort}`;
	webUrl = `http://app.${DOMAIN}:${webPort}`;

	const cookieDomain = sessionCookieDomain({
		BETTER_AUTH_URL: apiUrl,
		CORS_ORIGIN: webUrl,
		NODE_ENV: "production",
	});
	assert.equal(
		cookieDomain,
		`app.${DOMAIN}`,
		"the production cookie must reach the web app's host"
	);
	auth = betterAuth({
		// The production settings of packages/auth/src/index.ts.
		advanced: {
			crossSubDomainCookies: { domain: cookieDomain, enabled: true },
			defaultCookieAttributes: {
				httpOnly: true,
				sameSite: "none",
				secure: true,
			},
			useSecureCookies: true,
		},
		baseURL: apiUrl,
		database: memoryAdapter({
			account: [],
			session: [],
			user: [],
			verification: [],
		}),
		emailAndPassword: { enabled: true },
		logger: { disabled: true },
		secret: "e2e-only-secret-that-is-long-enough-for-better-auth",
		trustedOrigins: [webUrl],
	});
	await auth.api.signUpEmail({ body: MEMBER });

	apiServer = createHttpServer((request, response) => {
		handleApi(request, response).catch((error) => {
			sendJson(
				request,
				response,
				{ error: error instanceof Error ? error.message : String(error) },
				500
			);
		});
	});
	await new Promise((resolveListen, reject) => {
		apiServer.once("error", reject);
		apiServer.listen(apiPort, "127.0.0.1", resolveListen);
	});

	nextProcess = spawn(
		process.execPath,
		[nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(webPort)],
		{
			cwd: webRoot,
			env: {
				...process.env,
				NEXT_PUBLIC_SERVER_URL: apiUrl,
				NEXT_TELEMETRY_DISABLED: "1",
				NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${DNS_PRELOAD}`,
			},
			stdio: "pipe",
		}
	);
	const keep = (chunk) => {
		nextOutput = `${nextOutput}${chunk.toString()}`.slice(-12_000);
	};
	nextProcess.stdout.on("data", keep);
	nextProcess.stderr.on("data", keep);
	await waitForNext();
	browser = await chromium.launch({
		args: [`--host-resolver-rules=MAP *.${DOMAIN} 127.0.0.1`],
		headless: true,
	});
}

async function stopFixture() {
	await browser?.close();
	if (nextProcess && nextProcess.exitCode === null) {
		if (process.platform === "win32") {
			spawnSync("taskkill", ["/PID", String(nextProcess.pid), "/T", "/F"], {
				stdio: "ignore",
			});
		} else {
			nextProcess.kill("SIGTERM");
		}
	}
	apiServer?.close();
	apiServer?.closeAllConnections?.();
}

async function newPage() {
	const context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
	});
	const page = await context.newPage();
	page.setDefaultTimeout(20_000);
	page.setDefaultNavigationTimeout(90_000);
	return page;
}

function pathOf(page) {
	return new URL(page.url()).pathname;
}

async function signIn(page, returnPath) {
	await page.goto(`${webUrl}/login?redirect=${encodeURIComponent(returnPath)}`);
	await page.locator('input[type="email"]').fill(MEMBER.email);
	await page.locator('input[type="password"]').fill(MEMBER.password);
	await page.getByRole("button", { exact: true, name: "Sign in" }).click();
	await page.waitForURL((url) => url.pathname === returnPath, {
		timeout: 60_000,
	});
}

describe("signed-in pages, web app and API on two hosts", () => {
	before(startFixture, { timeout: 180_000 });
	after(stopFixture);

	it("sends a signed-out visitor to /login", { timeout: 120_000 }, async () => {
		const page = await newPage();
		await page.goto(`${webUrl}/profile`);
		assert.equal(pathOf(page), "/login");
		await page.context().close();
	});

	it("keeps a member signed in on every signed-in page, reloads included", {
		timeout: 900_000,
	}, async () => {
		const page = await newPage();
		await signIn(page, "/profile");

		// The session cookie is scoped to the web app's host, which the auth
		// server is under, so the web app's server sees it too.
		const sessionCookie = (await page.context().cookies(webUrl)).find(
			(cookie) => cookie.name.endsWith("better-auth.session_token")
		);
		assert.ok(sessionCookie, "the web host must receive the session cookie");
		assert.equal(
			sessionCookie.domain.replace(LEADING_DOT, ""),
			`app.${DOMAIN}`
		);

		const bounced = [];
		for (const path of SIGNED_IN_PAGES) {
			const answer = await page.goto(`${webUrl}${path}`);
			if (pathOf(page) !== path) {
				bounced.push(`${path} -> ${pathOf(page)}`);
				continue;
			}
			assert.ok(
				(answer?.status() ?? 0) < 400,
				[
					`${path} answered ${answer?.status()}`,
					...state.apiCalls.slice(-12),
					nextOutput.slice(-4000),
				].join("\n")
			);
			await page.reload();
			if (pathOf(page) !== path) {
				bounced.push(`${path} (after a reload) -> ${pathOf(page)}`);
			}
		}
		assert.deepEqual(bounced, [], "signed-in pages sent the member away");
		await page.context().close();
	});
});
