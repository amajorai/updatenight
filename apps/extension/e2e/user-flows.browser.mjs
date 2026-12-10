import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";

const extensionRoot = resolve(import.meta.dirname, "..");
const buildRoot = resolve(extensionRoot, ".output/chrome-mv3");
// WEB_BASE of lib/site.ts, which this plain script cannot import.
const WEB_BASE = "https://app.updatenight.com";
const contentTypes = {
	".css": "text/css; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".png": "image/png",
	".svg": "image/svg+xml",
};
const entries = [
	{
		_id: "tool-1",
		kind: "tool",
		slug: "pixel-editor",
		name: "Pixel Editor",
		tagline: "Make pixel art",
		categories: ["Design"],
		pricing: "free",
		ogImage: null,
		homepageUrl: "https://pixel.example",
	},
	{
		_id: "skill-1",
		kind: "skill",
		slug: "code-helper",
		name: "Code Helper",
		tagline: "Write better code",
		categories: ["Development"],
		pricing: "free",
		ogImage: null,
		homepageUrl: "https://skill.example",
	},
	{
		_id: "mcp-1",
		kind: "mcp",
		slug: "github-server",
		name: "GitHub Server",
		tagline: "Connect GitHub",
		categories: ["Development"],
		pricing: "free",
		ogImage: null,
		homepageUrl: "https://mcp.example",
	},
];
let artifactServer;
let browser;
let baseUrl;

before(async () => {
	artifactServer = createServer(async (request, response) => {
		const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
		const filePath = resolve(buildRoot, `.${decodeURIComponent(pathname)}`);
		if (!filePath.startsWith(`${buildRoot}${sep}`)) {
			response.writeHead(403).end();
			return;
		}

		try {
			const content = await readFile(filePath);
			response.writeHead(200, {
				"Content-Type": contentTypes[extname(filePath)] ?? "application/octet-stream",
			});
			response.end(content);
		} catch {
			response.writeHead(404).end();
		}
	});
	await new Promise((resolveListen) => artifactServer.listen(0, "127.0.0.1", resolveListen));
	const address = artifactServer.address();
	assert.ok(address && typeof address !== "string");
	baseUrl = `http://127.0.0.1:${address.port}`;
	browser = await chromium.launch({ args: ["--no-sandbox"], headless: true });
});

after(async () => {
	await browser?.close();
	if (artifactServer?.listening) {
		await new Promise((resolveClose) => artifactServer.close(resolveClose));
	}
});

async function openExtensionPage(
	path,
	viewport = { width: 1280, height: 900 },
	{ authenticated = true } = {},
) {
	const page = await browser.newPage({ viewport });
	page.setDefaultTimeout(5000);
	page.on("pageerror", (error) => process.stderr.write(`Extension page error: ${error.message}\n`));
	page.on("console", (message) => {
		if (message.type() === "error") {
			process.stderr.write(`Extension page console: ${message.text()}\n`);
		}
	});
	await page.addInitScript(({ fixtureEntries, isAuthenticated }) => {
		const storage = isAuthenticated ? { un_token: "browser-test-token" } : {};
		const testState = {
			fail: { search: false, news: false, library: false, chat: false },
			openedTabs: [],
			requests: [],
			messages: [],
			runtimeListeners: [],
			librarySaves: [{
				_id: "save-1",
				entryId: fixtureEntries[0],
				tags: [],
				note: "",
				createdAt: "2026-09-26T00:00:00.000Z",
			}],
			chatAnswer: "Use GitHub Server to connect your repository.",
		};
		window.__extensionTest = testState;
		window.browser = {
			storage: {
				local: {
					get: async (key) => ({ [key]: storage[key] }),
					set: async (values) => Object.assign(storage, values),
					remove: async (keys) => {
						for (const key of keys) delete storage[key];
					},
				},
			},
			runtime: {
				onMessage: {
					addListener: (listener) => testState.runtimeListeners.push(listener),
					removeListener: (listener) => {
						testState.runtimeListeners = testState.runtimeListeners.filter(
							(registeredListener) => registeredListener !== listener,
						);
					},
			},
				sendMessage: async (message) => {
					testState.messages.push(message);
					return { ok: true };
				},
			},
			tabs: {
				create: async (tab) => testState.openedTabs.push(tab.url),
			},
		};
		window.browser.runtime.id = "browser-test";
		window.chrome = window.browser;
		window.fetch = async (input, init) => {
			const url = new URL(String(input));
			const options = init && typeof init === "object" ? init : {};
			const headers = new Headers(options.headers);
			testState.requests.push({
				path: url.pathname,
				method: options.method ?? "GET",
				authorization: headers.get("Authorization"),
				body: typeof options.body === "string" ? options.body : null,
			});
			const response = (body, status = 200) => new Response(JSON.stringify(body), {
				status,
				headers: { "Content-Type": "application/json" },
			});

			if (url.pathname === "/api/auth/device/code") {
				return response({
					device_code: "device-browser-1",
					user_code: "ABCD-EFGH",
					verification_uri: "https://app.updatenight.com/device",
					verification_uri_complete: "https://app.updatenight.com/device?user_code=ABCD-EFGH",
					interval: 5,
					expires_in: 600,
				});
			}
			if (url.pathname === "/api/auth/get-session") {
				return response({
					session: { id: "session-1" },
					user: {
						id: "user-1",
						email: "browser@example.test",
						name: "Browser Test",
						image: null,
						role: "user",
					},
				});
			}
			if (url.pathname === "/api/search") {
				return testState.fail.search
					? response({ error: "Search service unavailable" }, 503)
					: response({ items: fixtureEntries, total: fixtureEntries.length, blurred: false });
			}
			if (url.pathname === "/api/news") {
				return testState.fail.news
					? response({ error: "News service unavailable" }, 503)
					: response({
						items: [{
							_id: "news-1",
							title: "A useful AI update",
							summary: "A summary",
							sourceUrl: "https://news.example/story",
							sourceName: "News Source",
							postedAt: "2026-09-26T00:00:00.000Z",
							category: "Tools",
							sentiment: "neutral",
						}],
						total: 1,
					});
			}
			if (url.pathname === "/api/library") {
				return testState.fail.library
					? response({ error: "Library service unavailable" }, 503)
					: response(testState.librarySaves);
			}
			if (url.pathname === "/api/library/saves" && options.method === "POST") {
				const body = JSON.parse(String(options.body ?? "{}"));
				const entry = fixtureEntries.find((fixtureEntry) => fixtureEntry._id === body.entryId);
				if (!entry) return response({ error: "Catalog entry not found" }, 404);
				const savedEntry = {
					_id: `save-${entry._id}`,
					entryId: entry,
					tags: Array.isArray(body.tags) ? body.tags : [],
					note: "",
					createdAt: "2026-09-27T00:00:00.000Z",
				};
				testState.librarySaves = [
					...testState.librarySaves.filter((save) => save.entryId?._id !== entry._id),
					savedEntry,
				];
				return response(savedEntry);
			}
			if (url.pathname.startsWith("/api/library/saves/by-entry/")) {
				if (options.method === "DELETE") {
					const entryId = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
					testState.librarySaves = testState.librarySaves.filter(
						(save) => save.entryId?._id !== entryId,
					);
				}
				return response({ ok: true });
			}
			if (url.pathname === "/api/chat" && options.method === "POST") {
				return testState.fail.chat
					? response({ error: "Chat service unavailable" }, 503)
					: response({ answer: testState.chatAnswer, sources: [] });
			}
			return response({ error: "Unhandled browser test request" }, 404);
		};
	}, { fixtureEntries: entries, isAuthenticated: authenticated });
	await page.goto(`${baseUrl}${path}`);
	return page;
}

describe("extension browser workflows", () => {
	it("signs in after the device authorization is approved", async () => {
		const page = await openExtensionPage(
			"/popup.html",
			{ width: 380, height: 600 },
			{ authenticated: false },
		);
		try {
			await page.getByRole("button", { name: "Sign in", exact: true }).click();
			await page.getByText("Waiting for you to approve").waitFor();

			const startedFlow = await page.evaluate(() => ({
				openedTabs: window.__extensionTest.openedTabs,
				startMessages: window.__extensionTest.messages.filter(
					(message) => message.type === "START_POLL",
				),
			}));
			assert.deepEqual(startedFlow.openedTabs, [
				"https://app.updatenight.com/device?user_code=ABCD-EFGH",
			]);
			assert.deepEqual(startedFlow.startMessages, [{
				type: "START_POLL",
				deviceCode: "device-browser-1",
				interval: 5,
				expiresIn: 600,
			}]);

			await page.evaluate(() => {
				for (const listener of window.__extensionTest.runtimeListeners) {
					listener({ type: "AUTH_COMPLETE", token: "approved-device-token" });
				}
			});
			await page.getByRole("button", { name: "Sign out Browser" }).waitFor();
			await page.getByRole("button", { name: "Sign in", exact: true }).waitFor({
				state: "detached",
			});

			const authenticatedSessionRequest = await page.evaluate(() =>
				window.__extensionTest.requests.find((request) =>
					request.path === "/api/auth/get-session"
					&& request.authorization === "Bearer approved-device-token",
				),
			);
			assert.ok(authenticatedSessionRequest, "approved token is used to load the signed-in session");
		} finally {
			await page.close();
		}
	});

	it("returns to sign-in and stops polling when device authorization is canceled", async () => {
		const page = await openExtensionPage(
			"/popup.html",
			{ width: 380, height: 600 },
			{ authenticated: false },
		);
		try {
			await page.getByRole("button", { name: "Sign in", exact: true }).click();
			await page.getByText("Waiting for you to approve").waitFor();
			await page.getByRole("button", { name: "Cancel", exact: true }).click();

			await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
			await page.getByText("Waiting for you to approve").waitFor({ state: "detached" });
			const stopMessage = await page.evaluate(() =>
				window.__extensionTest.messages.find((message) => message.type === "STOP_POLL"),
			);
			assert.deepEqual(stopMessage, { type: "STOP_POLL", deviceCode: "device-browser-1" });
			assert.equal(
				await page.getByRole("button", { name: "Sign in", exact: true }).isEnabled(),
				true,
			);
		} finally {
			await page.close();
		}
	});

	it("shows device denial and makes sign-in available again", async () => {
		const page = await openExtensionPage(
			"/popup.html",
			{ width: 380, height: 600 },
			{ authenticated: false },
		);
		try {
			await page.getByRole("button", { name: "Sign in", exact: true }).click();
			await page.getByText("Waiting for you to approve").waitFor();
			await page.evaluate(() => {
				for (const listener of window.__extensionTest.runtimeListeners) {
					listener({ type: "AUTH_FAILED", message: "Device authorization was denied." });
				}
			});

			await page.getByRole("alert").getByText("Device authorization was denied.").waitFor();
			await page.getByText("Waiting for you to approve").waitFor({ state: "detached" });
			assert.equal(
				await page.getByRole("button", { name: "Sign in", exact: true }).isEnabled(),
				true,
			);
		} finally {
			await page.close();
		}
	});

	it("opens every new-tab search result on its catalog detail route", async () => {
		const page = await openExtensionPage("/newtab.html");
		try {
			const search = page.getByPlaceholder("Search tools, skills, MCPs…");
			await search.fill("catalog entries");
			await page.locator(`a[href^="${WEB_BASE}/"]`).nth(2).waitFor();

			const hrefs = await page.locator(`a[href^="${WEB_BASE}/"]`).evaluateAll(
				(links) => links.map((link) => link.href).sort(),
			);
			assert.deepEqual(hrefs, [
				`${WEB_BASE}/mcp/github-server`,
				`${WEB_BASE}/skills/code-helper`,
				`${WEB_BASE}/tools/pixel-editor`,
			].sort());
			if (process.env.EXTENSION_E2E_PROOF_PATH) {
				await page.screenshot({
					path: process.env.EXTENSION_E2E_PROOF_PATH,
					fullPage: true,
				});
			}
		} finally {
			await page.close();
		}
	});

	it("shows recoverable errors when popup search, news, and library requests fail", async () => {
		const page = await openExtensionPage("/popup.html", { width: 380, height: 600 });
		try {
			// The popup opens on Save when signed in; search is one tab over.
			await page.getByRole("button", { name: "Search", exact: true }).click();
			const search = page.getByPlaceholder("Search tools, skills, MCPs…");
			await search.waitFor();
			await page.evaluate(() => { window.__extensionTest.fail.search = true; });
			await search.fill("catalog entries");
			await search.press("Enter");
			await page.getByRole("alert").getByText("Search failed. Try again.").waitFor();
			await page.evaluate(() => { window.__extensionTest.fail.search = false; });
			await page.getByRole("button", { name: "Try again" }).click();
			await page.getByText("Pixel Editor").waitFor();

			await page.evaluate(() => { window.__extensionTest.fail.news = true; });
			await page.getByRole("button", { name: "News", exact: true }).click();
			await page.getByRole("alert").getByText("News failed to load. Try again.").waitFor();
			await page.evaluate(() => { window.__extensionTest.fail.news = false; });
			await page.getByRole("button", { name: "Try again" }).click();
			await page.getByText("A useful AI update").waitFor();

			await page.evaluate(() => { window.__extensionTest.fail.library = true; });
			await page.getByRole("button", { name: "Library", exact: true }).click();
			await page.getByRole("alert").getByText("Library failed to load. Try again.").waitFor();
			await page.evaluate(() => { window.__extensionTest.fail.library = false; });
			await page.getByRole("button", { name: "Try again" }).click();
			await page.getByText("Pixel Editor").waitFor();
		} finally {
			await page.close();
		}
	});

	it("saves an entry, removes it, and reloads the library from the changed saved state", async () => {
		const page = await openExtensionPage("/popup.html", { width: 380, height: 600 });
		try {
			// The popup opens on Save when signed in; search is one tab over.
			await page.getByRole("button", { name: "Search", exact: true }).click();
			const search = page.getByPlaceholder("Search tools, skills, MCPs…");
			await search.fill("catalog entries");
			await search.press("Enter");
			await page.getByText("GitHub Server", { exact: true }).waitFor();
			assert.equal(await page.getByTitle("Save to library").count(), 3);
			await page.getByTitle("Save to library").nth(2).click();
			await page.getByTitle("Remove from library").waitFor();

			const savedEntry = await page.evaluate(() => ({
				entries: window.__extensionTest.librarySaves.map((save) => save.entryId?._id),
				request: window.__extensionTest.requests.find((request) =>
					request.path === "/api/library/saves" && request.method === "POST",
				),
			}));
			assert.ok(savedEntry.entries.includes("mcp-1"), "save request mutates the library fixture");
			assert.ok(savedEntry.request, "save request reaches the library endpoint");
			assert.equal(JSON.parse(savedEntry.request.body).entryId, "mcp-1");

			await page.getByRole("button", { name: "Library", exact: true }).click();
			await page.getByText("Pixel Editor", { exact: true }).waitFor();
			await page.getByText("GitHub Server", { exact: true }).waitFor();
			await page.getByTitle("Remove from library").last().click();
			await page.getByText("GitHub Server", { exact: true }).waitFor({ state: "detached" });
			await page.getByText("Pixel Editor", { exact: true }).waitFor();

			await page.getByRole("button", { name: "Search", exact: true }).click();
			await page.getByRole("button", { name: "Library", exact: true }).click();
			await page.getByText("Pixel Editor", { exact: true }).waitFor();
			await page.getByText("GitHub Server", { exact: true }).waitFor({ state: "detached" });
			const removedEntry = await page.evaluate(() => ({
				entries: window.__extensionTest.librarySaves.map((save) => save.entryId?._id),
				request: window.__extensionTest.requests.find((request) =>
					request.path === "/api/library/saves/by-entry/mcp-1"
					&& request.method === "DELETE",
				),
			}));
			assert.deepEqual(removedEntry.entries, ["tool-1"]);
			assert.ok(removedEntry.request, "remove request reaches the library endpoint");
		} finally {
			await page.close();
		}
	});

	it("sends a chat prompt and shows the catalog answer", async () => {
		const page = await openExtensionPage("/popup.html", { width: 380, height: 600 });
		try {
			await page.getByRole("button", { name: "Chat", exact: true }).click();
			const prompt = "How do I connect GitHub?";
			const input = page.getByPlaceholder("Ask about tools, frameworks, MCPs…");
			await input.fill(prompt);
			await input.press("Enter");

			await page.getByText(prompt, { exact: true }).waitFor();
			await page.getByText("Use GitHub Server to connect your repository.", { exact: true }).waitFor();
			const chatRequest = await page.evaluate(() =>
				window.__extensionTest.requests.find((request) =>
					request.path === "/api/chat" && request.method === "POST",
				),
			);
			assert.equal(JSON.parse(chatRequest.body).query, prompt);
			assert.equal(chatRequest.authorization, "Bearer browser-test-token");
		} finally {
			await page.close();
		}
	});

	it("keeps the prompt visible and shows a useful error when chat fails", async () => {
		const page = await openExtensionPage("/popup.html", { width: 380, height: 600 });
		try {
			await page.getByRole("button", { name: "Chat", exact: true }).click();
			await page.evaluate(() => { window.__extensionTest.fail.chat = true; });
			const prompt = "Find me a database MCP";
			const input = page.getByPlaceholder("Ask about tools, frameworks, MCPs…");
			await input.fill(prompt);
			await page.getByTitle("Send").click();

			await page.getByText(prompt, { exact: true }).waitFor();
			await page.getByText("Something went wrong. Please try again.", { exact: true }).waitFor();
			assert.equal(await page.getByTitle("Send").isEnabled(), false);
		} finally {
			await page.close();
		}
	});
});
