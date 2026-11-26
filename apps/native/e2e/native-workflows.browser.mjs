import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { after, before, describe, it } from "node:test";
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
const seedNewsItem = {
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
let webUrl;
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

async function openNativePage({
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

function lastExactText(page, text) {
	return page.getByText(text, { exact: true }).last();
}

async function followExternalUrl(context, page, url, activate) {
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

before(async () => {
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
});

after(async () => {
	await browser?.close();
	if (expoProcess && expoProcess.exitCode === null) {
		expoProcess.kill();
	}
	if (apiServer?.listening) {
		await new Promise((resolveClose) => apiServer.close(resolveClose));
	}
});

describe("native app browser workflows", () => {
	it("filters Explore by kind, opens entry details, and returns to Explore", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Explore", { exact: true }).last().click();
			await page.getByPlaceholder("Search tools...").waitFor();
			try {
				await lastExactText(page, "Vector Search Kit").waitFor();
			} catch {
				throw new Error(
					`Explore did not render the tool fixture. API requests: ${JSON.stringify(fixture.requests)}. Screen: ${(await page.locator("body").innerText()).slice(0, 1200)}`,
				);
			}

			await page.getByText("Skills", { exact: true }).click();
			await page.getByPlaceholder("Search skills...").waitFor();
			await lastExactText(page, "Review Assistant").waitFor();
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.method === "GET" &&
						request.pathname === "/api/entries" &&
						new URLSearchParams(request.search).get("kind") === "skill",
					),
				"switching to Skills should request skills from the catalog API",
			);

			const reviewResult = lastExactText(page, "Review Assistant");
			await reviewResult.scrollIntoViewIfNeeded();
			const reviewHitTest = await page.evaluate((text) => {
				const target = [...document.querySelectorAll('[dir="auto"]')]
					.filter((element) => element.textContent?.trim() === text)
					.at(-1);
				if (!target) return { found: false };
				const rect = target.getBoundingClientRect();
				const hit = document.elementFromPoint(
					rect.left + rect.width / 2,
					rect.top + rect.height / 2,
				);
				const describe = (element) =>
					element && {
						ariaLabel: element.getAttribute("aria-label"),
						className: String(element.className).slice(0, 180),
						role: element.getAttribute("role"),
						tagName: element.tagName,
						text: element.textContent?.trim().slice(0, 80),
					};
				return {
					found: true,
					receivesPointer: hit === target || target.contains(hit),
					target: describe(target),
					hit: describe(hit),
				};
			}, "Review Assistant");
			if (process.env.NATIVE_EXPLORE_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_EXPLORE_PROOF_PATH,
					fullPage: true,
				});
			}
			assert.equal(
				reviewHitTest.receivesPointer,
				true,
				`Explore result is covered at its click point: ${JSON.stringify(reviewHitTest)}`,
			);
			await reviewResult.click();
			await page.waitForURL(/\/entry\/skill\/review-assistant$/);
			await lastExactText(page, "Review Assistant").waitFor();
			await page.getByText("Inspect a change and explain concrete regression risks.", { exact: true }).waitFor();
			await page.getByText("Categories", { exact: true }).waitFor();
			assert.equal(
				fixture.requests.some(
					(request) => request.pathname === "/api/entries/skill/review-assistant",
				),
				true,
			);

			await page.getByRole("button", { name: "Back", exact: true }).click();
			await page.getByPlaceholder("Search skills...").waitFor();
			await lastExactText(page, "Review Assistant").waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("renders Feed news and trending results, opens a detail, and follows the news source", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Trending", { exact: true }).waitFor();
			await page.getByText("Latest News", { exact: true }).waitFor();
			await page.getByText(seedNewsItem.title, { exact: true }).waitFor();
			await page.getByText(seedNewsItem.summary, { exact: true }).waitFor();
			await page.getByText(seedNewsItem.whyItMatters, { exact: true }).waitFor();
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.pathname === "/api/news" &&
						new URLSearchParams(request.search).get("days") === "7" &&
						new URLSearchParams(request.search).get("limit") === "10",
				),
				"Feed should request the latest week of news",
			);
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.pathname === "/api/entries" &&
						new URLSearchParams(request.search).get("limit") === "12",
				),
				"Feed should load trending catalog entries",
			);

			await page.getByText("Vector Search Kit", { exact: true }).first().click();
			await page.waitForURL(/\/entry\/tool\/vector-search-kit$/);
			await page.getByText("Index documents and retrieve relevant results.", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Back", exact: true }).click();
			await page.getByText(seedNewsItem.title, { exact: true }).scrollIntoViewIfNeeded();

			const sourcePage = await followExternalUrl(
				context,
				page,
				seedNewsItem.sourceUrl,
				() => page.getByText(seedNewsItem.title, { exact: true }).click(),
			);
			assert.equal(sourcePage.url(), seedNewsItem.sourceUrl);
			if (sourcePage !== page) await sourcePage.close();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}

		const emptyFeed = await openNativePage({ news: [] });
		try {
			await emptyFeed.page.getByText("No news yet. Check back soon.", { exact: true }).waitFor();
			assert.deepEqual(emptyFeed.pageErrors, []);
		} finally {
			await emptyFeed.context.close();
		}
	});

	it("searches, filters results, shows an empty result state, and opens a result", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Search", { exact: true }).last().click();
			await page.getByText("AI-Powered Search", { exact: true }).waitFor();
			const search = page.getByPlaceholder("Search AI tools, skills, MCP...");
			const searchButton = page.getByRole("button", { name: "Search", exact: true });
			await search.fill("x");
			assert.equal(await searchButton.isDisabled(), true);
			await search.fill("catalog");
			await searchButton.click();
			try {
				await page.getByText('3 results for "catalog"', { exact: true }).waitFor();
			} catch {
				throw new Error(
					`Search did not render results. API requests: ${JSON.stringify(fixture.requests)}. Screen: ${(await page.locator("body").innerText()).slice(0, 1200)}`,
				);
			}
			await lastExactText(page, "Vector Search Kit").waitFor();
			await lastExactText(page, "Review Assistant").waitFor();
			await lastExactText(page, "MCP Bridge").waitFor();

			await page.getByText("Tools", { exact: true }).click();
			await page.getByText('1 result for "catalog"', { exact: true }).waitFor();
			await lastExactText(page, "Vector Search Kit").waitFor();
			assert.ok(
				fixture.requests.some(
					(request) =>
						request.pathname === "/api/search" &&
						request.payload?.q === "catalog" &&
						request.payload?.kind === "tool",
					),
				"the kind chip should re-run search with the selected kind",
			);

			await search.fill("nothing matches");
			await searchButton.click();
			await page.getByText('No results found for "nothing matches"', { exact: true }).waitFor();

			await search.fill("catalog");
			await searchButton.click();
			await page.getByText('1 result for "catalog"', { exact: true }).waitFor();
			await lastExactText(page, "Vector Search Kit").click();
			await page.waitForURL(/\/entry\/tool\/vector-search-kit$/);
			await lastExactText(page, "Vector Search Kit").waitFor();
			await page.getByText("Index documents and retrieve relevant results.", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Visit Website" }).waitFor();
			assert.ok(
				fixture.requests.some(
					(request) => request.pathname === "/api/entries/tool/vector-search-kit",
				),
			);
			await page.getByRole("button", { name: "Back", exact: true }).click();
			await page.getByPlaceholder("Search AI tools, skills, MCP...").waitFor();
			await lastExactText(page, "Vector Search Kit").waitFor();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("shows the search quota state and opens the plan page", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage({
			searchQuotaReached: true,
		});
		try {
			await page.getByText("Search", { exact: true }).last().click();
			const search = page.getByPlaceholder("Search AI tools, skills, MCP...");
			await search.fill("catalog");
			await page.getByRole("button", { name: "Search", exact: true }).click();
			await page.getByText("Search Quota Reached", { exact: true }).waitFor();
			await page.getByText("You've used your weekly search quota. Upgrade for more searches.", { exact: true }).waitFor();
			assert.ok(
				fixture.requests.some(
					(request) => request.pathname === "/api/search" && request.payload?.q === "catalog",
				),
				"the quota notice should follow a real search request",
			);

			const pricingPage = await followExternalUrl(
				context,
				page,
				"https://updatenight.com/pricing",
				() => page.getByRole("button", { name: "Upgrade Plan", exact: true }).click(),
			);
			assert.equal(pricingPage.url(), "https://updatenight.com/pricing");
			if (pricingPage !== page) await pricingPage.close();
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("streams an AI answer and displays the connection error state", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage({ signedIn: true });
		try {
			await page.goto(`${webUrl}/ai`, { waitUntil: "domcontentloaded" });
			await page.getByText("Ask me anything to get started", { exact: true }).waitFor();
			const composer = page.getByPlaceholder("Type a message...");
			await composer.fill("Find vector search tools");
			await composer.press("Enter");
			await page.getByText("The matching vector tools are ready.", { exact: true }).waitFor();
			await page.getByText("Thinking...", { exact: true }).waitFor({ state: "detached" });
			assert.equal(await composer.isEditable(), true, "the composer should be usable after the stream finishes");
			await page.getByRole("progressbar").waitFor({ state: "detached" });
			if (process.env.NATIVE_AI_SUCCESS_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_AI_SUCCESS_PROOF_PATH,
					fullPage: true,
				});
			}
			assert.equal(
				fixture.aiRequests[0]?.messages?.at(-1)?.parts?.[0]?.text,
				"Find vector search tools",
			);

			fixture.chatFailure = true;
			await composer.fill("Try the service again");
			await composer.press("Enter");
			await page.getByText("Please check your connection and try again.", { exact: true }).waitFor();
			const inlineError = page.getByText("AI service unavailable", { exact: true }).first();
			await inlineError.waitFor();
			const errorToast = page.getByRole("button", { name: /AI service unavailable/ });
			await errorToast.waitFor();
			assert.match(await errorToast.innerText(), /AI service unavailable/);
			assert.equal(
				await inlineError.evaluate((element) => Boolean(element.closest('button, [role="button"]'))),
				false,
				"the inline error and toast should be separate user-visible elements",
			);
			assert.equal(fixture.aiRequests.length, 2);
			assert.equal(await page.getByText(/\{"message":/).count(), 0);
			if (process.env.NATIVE_AI_ERROR_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_AI_ERROR_PROOF_PATH,
					fullPage: true,
				});
			}
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("theme toggle changes the rendered app palette and toggles back", async () => {
		const { context, page, pageErrors } = await openNativePage();
		try {
			const initialColors = await page.evaluate(() => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current ? getComputedStyle(current).backgroundColor : "transparent";
			});
			assert.notEqual(initialColors, "transparent", "the app surface should have a rendered background");
			if (process.env.NATIVE_E2E_PROOF_PATH) {
				await page.screenshot({
					path: process.env.NATIVE_E2E_PROOF_PATH,
					fullPage: true,
				});
			}

			const themeToggle = page.getByRole("button", {
				name: "Switch to dark theme",
				exact: true,
			});
			await themeToggle.click();
			await page.waitForFunction((initial) => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current && getComputedStyle(current).backgroundColor !== initial;
			}, initialColors);
			await page.getByRole("button", { name: "Switch to light theme", exact: true }).waitFor();
			const darkColors = await page.evaluate(() => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current ? getComputedStyle(current).backgroundColor : "transparent";
			});
			await page.getByRole("button", { name: "Switch to light theme", exact: true }).click();
			await page.waitForFunction((dark) => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current && getComputedStyle(current).backgroundColor !== dark;
			}, darkColors);
			await page.getByRole("button", { name: "Switch to dark theme", exact: true }).waitFor();
			const lightColors = await page.evaluate(() => {
				const trending = [...document.querySelectorAll("*")].find(
					(element) => element.textContent?.trim() === "Trending",
				);
				let current = trending;
				while (current && getComputedStyle(current).backgroundColor === "rgba(0, 0, 0, 0)") {
					current = current.parentElement;
				}
				return current ? getComputedStyle(current).backgroundColor : "transparent";
			});
			assert.equal(lightColors, initialColors, "switching back should restore the starting palette");
			assert.equal(await page.getByText("Trending", { exact: true }).count(), 1);
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("guest profile rejects invalid credentials and signed-in profile signs out", async () => {
		const guest = await openNativePage();
		try {
			await guest.page.getByText("Profile", { exact: true }).last().click();
			await guest.page.getByText("Welcome to Update Night", { exact: true }).waitFor();
			await guest.page.getByPlaceholder("email@example.com").first().fill("builder@example.test");
			await guest.page.getByPlaceholder("••••••••").first().fill("wrong-password");
			await guest.page.getByRole("button", { name: "Sign In", exact: true }).click();
			await guest.page.getByText("Invalid email or password", { exact: true }).first().waitFor();
			assert.equal(guest.fixture.session, null);
			assert.equal(await guest.page.getByText("Welcome to Update Night", { exact: true }).count(), 1);
			assert.deepEqual(guest.pageErrors, []);
		} finally {
			await guest.context.close();
		}

		const member = await openNativePage({ signedIn: true });
		try {
			await member.page.getByText("Profile", { exact: true }).last().click();
			await member.page.getByText("Native Test Builder", { exact: true }).waitFor();
			await lastExactText(member.page, "native@example.test").waitFor();
			await member.page.getByRole("button", { name: "Sign Out", exact: true }).click();
			await member.page.getByText("Welcome to Update Night", { exact: true }).waitFor();
			assert.equal(member.fixture.session, null);
			assert.ok(
				member.fixture.requests.some(
					(request) =>
						request.method === "POST" &&
						request.pathname === "/api/auth/sign-out",
				),
				"sign out should clear the server session",
			);
			assert.deepEqual(member.pageErrors, []);
		} finally {
			await member.context.close();
		}
	});

	it("creates an account and switches the profile to the signed-in account", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage();
		try {
			await page.getByText("Profile", { exact: true }).last().click();
			await page.getByText("Welcome to Update Night", { exact: true }).waitFor();
			await page.getByPlaceholder("John Doe").fill("New Native Builder");
			await page.getByPlaceholder("email@example.com").last().fill("new.native@example.test");
			await page.getByPlaceholder("••••••••").last().fill("secure-password-123");
			await page.getByRole("button", { name: "Create Account", exact: true }).click();
			await page.getByText("New Native Builder", { exact: true }).waitFor();
			await page.getByText("new.native@example.test", { exact: true }).first().waitFor();
			assert.deepEqual(fixture.session?.user, {
				id: "user-native-e2e",
				name: "New Native Builder",
				email: "new.native@example.test",
				image: null,
				role: "user",
			});
			const signup = fixture.requests.find(
				(request) => request.pathname === "/api/auth/sign-up/email",
			);
			assert.deepEqual(signup?.payload, {
				name: "New Native Builder",
				email: "new.native@example.test",
				password: "secure-password-123",
			});
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});

	it("opens web subscription management from the signed-in profile", async () => {
		const { context, page, fixture, pageErrors } = await openNativePage({ signedIn: true });
		try {
			await page.getByText("Profile", { exact: true }).last().click();
			await page.getByText("Native Test Builder", { exact: true }).waitFor();
			const accountPage = await followExternalUrl(
				context,
				page,
				"https://updatenight.com/account",
				() => page.getByRole("button", { name: "Manage Subscription", exact: true }).click(),
			);
			assert.equal(accountPage.url(), "https://updatenight.com/account");
			if (accountPage !== page) await accountPage.close();
			assert.ok(
				fixture.requests.some((request) => request.pathname === "/api/auth/get-session"),
				"subscription management should only be available for a loaded member session",
			);
			assert.deepEqual(pageErrors, []);
		} finally {
			await context.close();
		}
	});
});
