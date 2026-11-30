// Browser fixture for the native workflow tests: seed data, the Expo web server,
// the mocked native API pages and the before/after hooks the entry registers.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { chromium } from "playwright";

const nativeRoot = resolve(import.meta.dirname, "..");
const nativeRequire = createRequire(resolve(nativeRoot, "package.json"));
const expoBin = nativeRequire.resolve("expo/bin/cli");
const seedEntries = [
	{
		_id: "tool-vector-search",
		kind: "tool",
		slug: "vector-search-kit",
		name: "Vector Search Kit",
		tagline: "Build searchable AI knowledge bases.",
		description: "Index documents and retrieve relevant results.",
		categories: ["AI", "Search"],
		tags: ["embeddings", "retrieval"],
		pricing: "free",
		featured: true,
		status: "published",
		homepageUrl: "https://vector.example.test",
		sourceUrl: "https://github.com/example/vector-search-kit",
	},
	{
		_id: "skill-review-assistant",
		kind: "skill",
		slug: "review-assistant",
		name: "Review Assistant",
		tagline: "Review changes with clear, actionable feedback.",
		description: "Inspect a change and explain concrete regression risks.",
		categories: ["Development"],
		tags: ["code review"],
		pricing: "freemium",
		featured: false,
		status: "published",
		homepageUrl: "https://review.example.test",
		sourceUrl: "https://github.com/example/review-assistant",
	},
	{
		_id: "mcp-bridge",
		kind: "mcp",
		slug: "mcp-bridge",
		name: "MCP Bridge",
		tagline: "Connect an assistant to useful project data.",
		description: "A sample MCP server for project information.",
		categories: ["Development", "Productivity"],
		tags: ["mcp", "integration"],
		pricing: "free",
		featured: false,
		status: "published",
		homepageUrl: "https://bridge.example.test",
		sourceUrl: "https://github.com/example/mcp-bridge",
	},
];
export const seedNewsItem = {
	_id: "news-vector-release",
	title: "Vector retrieval gets a faster index",
	summary: "A new release cuts indexing time for large AI knowledge bases.",
	sourceUrl: "https://news.example.test/vector-release",
	sourceName: "Vector News",
	postedAt: new Date().toISOString(),
	topics: ["AI", "Search"],
	sentiment: "positive",
	category: "AI Tools",
	keyTakeaways: ["Indexing is faster."],
	whyItMatters: "Teams can refresh large knowledge bases more often.",
	aiProcessed: true,
};

let apiServer;
let expoProcess;
let browser;
let apiUrl;
export let webUrl;
let expoOutput = "";

function listen(server) {
	return new Promise((resolveListen, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			if (!address || typeof address === "string") {
				reject(new Error("Could not allocate a browser-test port"));
				return;
			}
			resolveListen(address.port);
		});
	});
}

async function waitForExpo() {
	const deadline = Date.now() + 120_000;
	let lastError = "No response yet";
	while (Date.now() < deadline) {
		if (expoProcess.exitCode !== null) {
			throw new Error(`Expo exited with ${expoProcess.exitCode}.\n${expoOutput}`);
		}
		try {
			const response = await fetch(webUrl, {
				signal: AbortSignal.timeout(2000),
			});
			if (response.status < 500) return;
			lastError = `HTTP ${response.status}`;
		} catch (error) {
			lastError = error instanceof Error ? error.message : String(error);
		}
		await new Promise((resolveDelay) => setTimeout(resolveDelay, 300));
	}
	throw new Error(`Expo failed its readiness probe: ${lastError}.\n${expoOutput}`);
}

async function reserveFreePort() {
	const server = createServer();
	const port = await listen(server);
	await new Promise((resolveClose, reject) => {
		server.close((error) => (error ? reject(error) : resolveClose()));
	});
	return port;
}

function makeSession(name = "Native Test Builder", email = "native@example.test") {
	return {
		session: {
			id: "session-native-e2e",
			token: "native-e2e-session-token",
			userId: "user-native-e2e",
			expiresAt: "2030-01-01T00:00:00.000Z",
			createdAt: "2029-01-01T00:00:00.000Z",
			updatedAt: "2029-01-01T00:00:00.000Z",
		},
		user: {
			id: "user-native-e2e",
			name,
			email,
			image: null,
			role: "user",
		},
	};
}

export async function openNativePage({
	signedIn = false,
	news = [seedNewsItem],
	searchQuotaReached = false,
	chatFailure = false,
} = {}) {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
		colorScheme: "light",
	});
	const page = await context.newPage();
	page.setDefaultTimeout(15_000);
	page.setDefaultNavigationTimeout(45_000);
	const fixture = {
		aiRequests: [],
		chatFailure,
		news,
		requests: [],
		searchQuotaReached,
		session: signedIn ? makeSession() : null,
	};
	const expoOrigin = new URL(webUrl).origin;
	await page.route(`${apiUrl}/**`, async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const method = request.method();
		let payload;
		if (method === "POST") {
			try {
				payload = request.postDataJSON();
			} catch {
				payload = undefined;
			}
		}
		fixture.requests.push({ method, pathname: url.pathname, search: url.search, payload });

		const send = (body, status = 200, headers = {}) =>
			route.fulfill({
				status,
				contentType: "application/json",
				headers: {
					"access-control-allow-origin": expoOrigin,
					"access-control-allow-credentials": "true",
					"access-control-allow-headers": "content-type, authorization",
					"access-control-allow-methods": "GET, POST, OPTIONS",
					...headers,
				},
				body: JSON.stringify(body),
			});

		if (method === "OPTIONS") return send({}, 204);
		if (url.pathname === "/api/auth/get-session") return send(fixture.session);
		if (url.pathname === "/api/auth/sign-in/email" && method === "POST") {
			return send({ message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" }, 401);
		}
		if (url.pathname === "/api/auth/sign-up/email" && method === "POST") {
			fixture.session = makeSession(String(payload?.name ?? ""), String(payload?.email ?? ""));
			return send(
				{ token: "native-e2e-session-token", user: fixture.session.user },
				200,
				{ "set-cookie": "better-auth.session_token=native-e2e-session-token; Path=/; SameSite=Lax" },
			);
		}
		if (url.pathname === "/api/auth/sign-out" && method === "POST") {
			fixture.session = null;
			return send({ success: true });
		}
		if (url.pathname === "/api/news") {
			return send({ items: fixture.news, total: fixture.news.length, page: 1, limit: 10 });
		}
		if (url.pathname === "/api/entries" && method === "GET") {
			const params = url.searchParams;
			const kind = params.get("kind");
			const query = (params.get("q") ?? "").toLowerCase();
			const items = seedEntries.filter((entry) => {
				const matchesKind = !kind || entry.kind === kind;
				const matchesQuery =
					!query ||
					`${entry.name} ${entry.tagline} ${entry.categories.join(" ")}`
						.toLowerCase()
						.includes(query);
				return matchesKind && matchesQuery;
			});
			return send({
				items,
				total: items.length,
				page: 1,
				limit: Number(params.get("limit") ?? 48),
				pages: items.length ? 1 : 0,
			});
		}
		if (url.pathname === "/api/search" && method === "POST") {
			const query = String(payload?.q ?? "").toLowerCase();
			const kind = payload?.kind;
			if (fixture.searchQuotaReached) {
				return send({ items: [], total: 8, query: payload?.q ?? "", blurred: true });
			}
			const items = query.includes("catalog")
				? seedEntries.filter((entry) => !kind || entry.kind === kind)
				: [];
			return send({
				items: items.map((entry) => ({
					entryId: entry._id,
					score: 1,
					kind: entry.kind,
					slug: entry.slug,
					name: entry.name,
					tagline: entry.tagline,
					categories: entry.categories,
					pricing: entry.pricing,
				})),
				total: items.length,
				query: payload?.q ?? "",
				blurred: false,
			});
		}
		if (url.pathname === "/ai" && method === "POST") {
			fixture.aiRequests.push(payload);
			if (fixture.chatFailure) {
				return send({ message: "AI service unavailable" }, 503);
			}
			const chunks = [
				{ type: "start", messageId: "assistant-native-e2e" },
				{ type: "text-start", id: "text-native-e2e" },
				{
					type: "text-delta",
					id: "text-native-e2e",
					delta: "The matching vector tools are ready.",
				},
				{ type: "text-end", id: "text-native-e2e" },
				{ type: "finish", finishReason: "stop" },
			];
			const body = `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`;
			return route.fulfill({
				status: 200,
				headers: {
					"access-control-allow-origin": expoOrigin,
					"access-control-allow-credentials": "true",
					"cache-control": "no-cache",
					"content-type": "text/event-stream",
					"vary": "Origin",
					"x-vercel-ai-ui-message-stream": "v1",
				},
				body,
			});
		}
		const detailMatch = url.pathname.match(/^\/api\/entries\/(tool|skill|mcp)\/([^/]+)$/);
		if (detailMatch && method === "GET") {
			const entry = seedEntries.find(
				(item) => item.kind === detailMatch[1] && item.slug === detailMatch[2],
			);
			return entry ? send(entry) : send({ message: "Not found" }, 404);
		}
		return send({ message: `Unhandled native E2E API request: ${method} ${url.pathname}` }, 404);
	});

	const pageErrors = [];
	page.on("pageerror", (error) => pageErrors.push(error.message));
	await page.goto(webUrl, { waitUntil: "domcontentloaded" });
	await page.getByText("Trending", { exact: true }).waitFor();
	return { context, page, fixture, pageErrors };
}

export function lastExactText(page, text) {
	return page.getByText(text, { exact: true }).last();
}

export async function followExternalUrl(context, page, url, activate) {
	await context.route(`${new URL(url).origin}/**`, (route) =>
		route.fulfill({
			body: "<!doctype html><title>External destination fixture</title>",
			contentType: "text/html",
		}),
	);
	const popupPromise = page
		.waitForEvent("popup", { timeout: 8000 })
		.then((popup) => popup)
		.catch(() => null);
	const navigationPromise = page
		.waitForURL(url, { timeout: 8000 })
		.then(() => page)
		.catch(() => null);
	await activate();
	const destination = await Promise.race([popupPromise, navigationPromise]);
	assert.ok(destination, `expected navigation to ${url}`);
	await destination.waitForURL(url);
	await destination.waitForLoadState("domcontentloaded");
	return destination;
}

export async function startNativeFixture() {
	apiServer = createServer((_request, response) => {
		response.writeHead(404, { "content-type": "application/json" });
		response.end(JSON.stringify({ message: "No API fixture handled this request" }));
	});
	const apiPort = await listen(apiServer);
	apiUrl = `http://localhost:${apiPort}`;
	const webPort = await reserveFreePort();
	webUrl = `http://localhost:${webPort}`;

	expoProcess = spawn(
		process.execPath,
		[expoBin, "start", "--web", "--port", String(webPort), "--offline"],
		{
			cwd: nativeRoot,
			env: {
				...process.env,
				EXPO_PUBLIC_SERVER_URL: apiUrl,
				EXPO_NO_TELEMETRY: "1",
				CI: "1",
			},
			stdio: "pipe",
		},
	);
	expoProcess.stdout.on("data", (chunk) => {
		expoOutput = `${expoOutput}${chunk.toString()}`.slice(-16_000);
	});
	expoProcess.stderr.on("data", (chunk) => {
		expoOutput = `${expoOutput}${chunk.toString()}`.slice(-16_000);
	});
	await waitForExpo();
	browser = await chromium.launch({ headless: true });
}

export async function stopNativeFixture() {
	await browser?.close();
	if (expoProcess && expoProcess.exitCode === null) {
		expoProcess.kill();
	}
	if (apiServer?.listening) {
		await new Promise((resolveClose) => apiServer.close(resolveClose));
	}
}
