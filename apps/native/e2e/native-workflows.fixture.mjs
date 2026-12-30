// Browser fixture for the native workflow tests: seed data, the Expo web server,
// the mocked native API pages and the before/after hooks the entry registers.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { secondStepRefusal } from "./sign-in-steps.fixture.mjs";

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
		repoUrl: "https://github.com/example/vector-search-kit",
		brand: { name: "Example Labs", slug: "example-labs", logo: null, verified: true },
		github: { stars: 14435 },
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
		repoUrl: "https://github.com/example/review-assistant",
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
		repoUrl: "https://github.com/example/mcp-bridge",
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
	outlet: { slug: "vector-news", name: "Vector News", logo: null },
};

export const seedPost = {
	author: { handle: "ada", name: "Ada Builder" },
	body: "Shipped a faster vector index today.",
	createdAt: new Date().toISOString(),
	id: "post-ada-1",
	likeCount: 3,
	liked: false,
	replyCount: 1,
	replyToId: null,
	rootId: null,
	tags: ["launch"],
	target: null,
	type: "update",
};

const seedReply = {
	...seedPost,
	author: { handle: "lin", name: "Lin Reviewer" },
	body: "Nice, how big was the speedup?",
	id: "post-lin-2",
	likeCount: 0,
	replyCount: 0,
	replyToId: "post-ada-1",
	rootId: "post-ada-1",
	tags: [],
	type: "reply",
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
	posts = [seedPost],
	colorScheme = "light",
	secondStep = false,
} = {}) {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
		colorScheme,
	});
	const page = await context.newPage();
	page.setDefaultTimeout(15_000);
	page.setDefaultNavigationTimeout(45_000);
	const fixture = {
		likes: new Map(),
		news,
		posts,
		requests: [],
		saves: [],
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
					"access-control-allow-headers": "content-type, authorization, x-captcha-response",
					"access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
					...headers,
				},
				body: JSON.stringify(body),
			});
		const signedInNow = () => fixture.session !== null;

		if (method === "OPTIONS") return send({}, 204);
		if (url.pathname === "/api/auth/get-session") return send(fixture.session);
		if (url.pathname === "/api/auth/sign-in/email" && method === "POST") {
			if (secondStep) return send({ twoFactorRedirect: true, twoFactorMethods: ["totp"] });
			return send({ message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" }, 401);
		}
		if (url.pathname.startsWith("/api/auth/two-factor/") && method === "POST") {
			const refusal = secondStepRefusal(url.pathname, payload?.code);
			if (refusal) return send(refusal, 401);
			fixture.session = makeSession();
			return send({ token: "native-e2e-session-token", user: fixture.session.user });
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
		if (url.pathname === "/api/community/feed" && method === "GET") {
			return send({ items: fixture.posts, total: fixture.posts.length, page: 1, limit: 20 });
		}
		if (url.pathname === "/api/news") {
			return send({ items: fixture.news, total: fixture.news.length, page: 1, limit: 10 });
		}
		const newsMatch = url.pathname.match(/^\/api\/news\/([^/]+)$/);
		if (newsMatch) {
			const story = fixture.news.find((item) => item._id === newsMatch[1]);
			return story ? send(story) : send({ error: "Story not found" }, 404);
		}
		if (url.pathname === "/api/community/items/reactions") {
			const items = {};
			for (const key of (url.searchParams.get("ids") ?? "").split(",")) {
				const like = fixture.likes.get(key);
				if (like) items[key] = { likeCount: 1, liked: true, replyCount: 0 };
			}
			return send({ items });
		}
		const itemLike = url.pathname.match(/^\/api\/community\/items\/(news|entry)\/([^/]+)\/like$/);
		if (itemLike && method === "POST") {
			if (!signedInNow()) return send({ error: "Sign in first" }, 401);
			const key = `${itemLike[1]}:${itemLike[2]}`;
			const liked = !fixture.likes.get(key);
			fixture.likes.set(key, liked);
			return send({ liked, likeCount: liked ? 1 : 0 });
		}
		const postLike = url.pathname.match(/^\/api\/community\/feed\/([^/]+)\/like$/);
		if (postLike && method === "POST") {
			if (!signedInNow()) return send({ error: "Sign in first" }, 401);
			const key = `post:${postLike[1]}`;
			const liked = !fixture.likes.get(key);
			fixture.likes.set(key, liked);
			return send({ liked, likeCount: liked ? 4 : 3 });
		}
		const itemReplies = url.pathname.match(/^\/api\/community\/items\/(news|entry)\/([^/]+)\/replies$/);
		if (itemReplies) {
			return send({
				item: {
					path: `/${itemReplies[1]}/${itemReplies[2]}`,
					target: { itemId: itemReplies[2], itemType: itemReplies[1] },
					title: "Item",
				},
				replies: { items: [], limit: 20, page: 1, total: 0 },
			});
		}
		const postMatch = url.pathname.match(/^\/api\/community\/posts\/([^/]+)(\/replies)?$/);
		if (postMatch) {
			const post = fixture.posts.find((item) => item.id === postMatch[1]);
			if (!post) return send({ error: "Post not found" }, 404);
			const replies = {
				items: [{ moreReplies: 0, post: seedReply, preview: [] }],
				limit: 20,
				page: 1,
				total: 1,
			};
			return send(postMatch[2] ? replies : { ancestors: [], item: null, post, replies });
		}
		if (url.pathname === "/api/community/quick-search") {
			const q = (url.searchParams.get("q") ?? "").toLowerCase();
			const hits = fixture.posts.filter((post) => post.body.toLowerCase().includes(q));
			return send({
				people: [],
				posts: hits.map((post) => ({
					author: { handle: post.author.handle, name: post.author.name },
					createdAt: post.createdAt,
					excerpt: post.body,
					id: post.id,
				})),
				projects: [],
				q,
				replies: [],
			});
		}
		if (url.pathname === "/api/community/profile/self") {
			if (!signedInNow()) return send({ error: "Sign in first" }, 401);
			return send({
				profile: {
					accountType: "builder",
					bio: "",
					displayName: fixture.session.user.name,
					handle: "native-builder",
					headline: "Builds with vectors",
					isPublic: true,
					location: "",
					openToWork: false,
					skills: [],
				},
				projects: [],
			});
		}
		if (url.pathname.startsWith("/api/library")) {
			if (!signedInNow()) return send({ error: "Sign in first" }, 401);
			if (url.pathname === "/api/library" && method === "GET") {
				return send(
					fixture.saves.map((entryId, index) => ({
						_id: `save-${index}`,
						createdAt: new Date().toISOString(),
						entryId: seedEntries.find((entry) => entry._id === entryId) ?? null,
					})),
				);
			}
			if (url.pathname === "/api/library/saves/check") {
				const entryId = url.searchParams.get("entryId");
				return send(fixture.saves.includes(entryId) ? { saved: true, saveId: "save-0" } : { saved: false });
			}
			if (url.pathname === "/api/library/saves" && method === "POST") {
				fixture.saves.unshift(String(payload?.entryId));
				return send({ _id: "save-new" }, 201);
			}
			const unsave = url.pathname.match(/^\/api\/library\/saves\/by-entry\/([^/]+)$/);
			if (unsave && method === "DELETE") {
				fixture.saves = fixture.saves.filter((id) => id !== unsave[1]);
				return send({ ok: true });
			}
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
				limit: Number(params.get("limit") ?? 24),
				pages: items.length ? 1 : 0,
			});
		}
		if (url.pathname === "/api/search" && method === "POST") {
			const query = String(payload?.q ?? "").toLowerCase();
			const items = query.includes("catalog") ? seedEntries : [];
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
		const detailMatch = url.pathname.match(/^\/api\/entries\/(tool|skill|mcp)\/([^/]+)$/);
		if (detailMatch && method === "GET") {
			const entry = seedEntries.find(
				(item) => item.kind === detailMatch[1] && item.slug === detailMatch[2],
			);
			return entry ? send(entry) : send({ error: "Not found" }, 404);
		}
		return send({ error: `Unhandled native E2E API request: ${method} ${url.pathname}` }, 404);
	});

	const pageErrors = [];
	page.on("pageerror", (error) => pageErrors.push(error.message));
	// The first visit waits for Metro to build the web bundle.
	await page.goto(webUrl, { waitUntil: "domcontentloaded", timeout: 180_000 });
	await page.getByText("Recent", { exact: true }).waitFor({ timeout: 120_000 });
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
