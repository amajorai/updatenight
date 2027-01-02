// Loads the built extension unpacked in Chromium and walks the 1.0 flows
// against a stand-in Update Night on this computer: sign in with the device
// code, the "On Update Night" card on a listed page, save from the card and
// from the popup, suggest a page, the private library, the options page, and
// the new tab page (its cases are in newtab-cases.mjs, more of the popup is
// in popup-cases.mjs).
//
// Run with `bun run test:browser`, which builds with WXT_API_URL and
// WXT_WEB_URL pointing at the stand-in. Test pages live on *.test names that
// Chromium maps to 127.0.0.1, so they count as public pages.
// SHOTS_DIR=<dir> saves light and dark screenshots of each step.
// STORE_DIR=<dir> also writes the 1280x800 store images and the promo tile.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";
import { newTools, picture, signedInNewTab, signedOutNewTab, stories } from "./newtab-cases.mjs";
import { popupCases } from "./popup-cases.mjs";
import { API, API_PORT, WEB, WEB_PORT } from "./ports.mjs";

const buildRoot = resolve(import.meta.dirname, "../.output/chrome-mv3");
const SHOTS_DIR = process.env.SHOTS_DIR;
const STORE_DIR = process.env.STORE_DIR;
const TOKEN = "e2e-device-token";
const LISTED = `http://inkpad.test:${WEB_PORT}/`;
const UNLISTED = `http://ledger-mcp.test:${WEB_PORT}/`;

const user = { id: "u-1", email: "tester@example.com", name: "Test Person", image: null, role: "user" };
const inkpad = {
	_id: "entry-inkpad",
	kind: "tool",
	slug: "inkpad",
	name: "Inkpad",
	tagline: "Write and edit long documents with an AI that keeps your voice.",
	categories: ["Writing"],
	homepageUrl: LISTED,
	ogImage: null,
};
// down: the feed, the search and the library answer 503. hold: the feed waits for this promise.
const state = { approved: false, items: [], bookmarks: [], requests: [], toolRequests: [], down: false, hold: null };
const NEEDS_UP = ["/api/news", "/api/entries", "/api/search", "/api/me/library/items"];
const servers = [];
let context;
let extensionId;
let worker;

function send(res, status, body, type = "application/json") {
	res.writeHead(status, {
		"Content-Type": type,
		"Access-Control-Allow-Origin": "*",
		"Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
		"Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
	});
	res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readBody(req) {
	let raw = "";
	for await (const chunk of req) raw += chunk;
	try {
		return JSON.parse(raw || "{}");
	} catch {
		return {};
	}
}

async function realLookup(urls) {
	// Store images show a real listed site with its real directory entry.
	try {
		const res = await fetch("https://api.updatenight.com/api/entries/lookup", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ urls }),
		});
		return res.ok ? ((await res.json()).items ?? []) : [];
	} catch {
		return [];
	}
}

async function api(req, res) {
	const url = new URL(req.url ?? "/", API);
	const authed = req.headers.authorization === `Bearer ${TOKEN}`;
	const body = req.method === "POST" ? await readBody(req) : null;
	state.requests.push({ method: req.method, path: url.pathname, body, auth: req.headers.authorization ?? null });
	if (req.method === "OPTIONS") return send(res, 204, "", "text/plain");
	if (state.down && NEEDS_UP.includes(url.pathname)) return send(res, 503, { error: "Down for the test" });
	switch (`${req.method} ${url.pathname}`) {
		case "POST /api/auth/device/code":
			return send(res, 200, {
				device_code: "device-1",
				user_code: "WXYZ-1234",
				verification_uri: `${WEB}/device`,
				verification_uri_complete: `${WEB}/device?user_code=WXYZ-1234`,
				expires_in: 600,
				interval: 1,
			});
		case "POST /api/auth/device/token":
			return state.approved
				? send(res, 200, { access_token: TOKEN, token_type: "Bearer" })
				: send(res, 400, { error: "authorization_pending" });
		case "GET /api/auth/get-session":
			return authed ? send(res, 200, { user, session: { id: "s-1" } }) : send(res, 200, null);
		case "POST /api/entries/lookup": {
			const urls = Array.isArray(body.urls) ? body.urls : [];
			const mine = urls.some((u) => u.includes("inkpad.test")) ? [inkpad] : [];
			return send(res, 200, { items: mine.length || !STORE_DIR ? mine : await realLookup(urls) });
		}
		case "POST /api/search":
			return send(res, 200, { items: state.found ?? [inkpad], total: 1, blurred: false });
		case "GET /api/news":
			await state.hold;
			return send(res, 200, { items: url.searchParams.has("q") ? stories.slice(1, 4) : stories, total: stories.length });
		case "GET /api/entries":
			await state.hold;
			return send(res, 200, { items: newTools });
		case "GET /api/library":
			if (!authed) return send(res, 401, { error: "Unauthorized" });
			return send(res, 200, state.bookmarks);
		case "GET /api/library/saves/check":
			return send(res, 200, { saves: [{ entryId: inkpad._id, saveId: "save-1", collectionIds: [] }] });
		case "GET /api/me/folders":
			return send(res, 200, { folders: [{ _id: "f-1", name: "Research", itemCount: 0 }] });
		case "GET /api/me/library/lookup": {
			const found = state.items.find((i) => i.url === url.searchParams.get("url"));
			return send(res, 200, { item: found ?? null });
		}
		case "GET /api/me/library/items":
			return send(res, 200, { items: [...state.items].reverse(), nextBefore: null });
		case "POST /api/me/library/items": {
			if (!authed) return send(res, 401, { error: "Unauthorized" });
			const now = new Date().toISOString();
			const item = {
				canonicalUrl: null, cover: null, favicon: null, siteName: null, tags: [], note: "",
				folderId: null, entryId: null, selection: null, imageUrl: null,
				...body, _id: `item-${state.items.length + 1}`, folder: body.folderId ? { _id: "f-1", name: "Research" } : null,
				entry: body.entryId === inkpad._id ? { _id: inkpad._id, kind: "tool", slug: "inkpad", name: "Inkpad", logo: null } : null,
				private: true, createdAt: now, updatedAt: now,
			};
			state.items.push(item);
			return send(res, 201, { item, created: true });
		}
		case "POST /api/tool-requests":
			if (!authed) return send(res, 401, { error: "Unauthorized" });
			state.toolRequests.push(body);
			return send(res, 201, { ok: true, id: `req-${state.toolRequests.length}` });
		default:
			if (req.method === "DELETE" && url.pathname.startsWith("/api/me/library/items/")) {
				state.items = state.items.filter((i) => !url.pathname.endsWith(`/${i._id}`));
				return send(res, 200, { ok: true });
			}
			return send(res, 404, { error: "Not found" });
	}
}

const page = (title, head, main) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#171717;background:#fafafa}header{padding:20px 48px;border-bottom:1px solid #e5e5e5;background:#fff;font-weight:600}
main{max-width:760px;margin:72px auto;padding:0 24px}h1{font-size:44px;line-height:1.1;margin:0 0 16px}p{color:#525252;font-size:19px}
.cta{display:inline-block;margin-top:24px;padding:12px 20px;border-radius:10px;background:#171717;color:#fff;text-decoration:none}
@media (prefers-color-scheme:dark){body{background:#0a0a0a;color:#f5f5f5}header{background:#111;border-color:#262626}p{color:#a3a3a3}.cta{background:#f5f5f5;color:#0a0a0a}}</style>
</head><body>${main}</body></html>`;

function web(req, res) {
	const host = (req.headers.host ?? "").split(":")[0];
	const url = new URL(req.url ?? "/", WEB);
	if (host === "inkpad.test") {
		return send(res, 200, page("Inkpad: write long documents with AI",
			'<meta property="og:title" content="Inkpad"><meta property="og:description" content="Write and edit long documents with an AI that keeps your voice."><meta property="og:site_name" content="Inkpad">',
			'<header>Inkpad</header><main><h1>Write long documents with an AI that keeps your voice</h1><p>Drafts, edits and outlines in one place. Bring your own notes and style guide.</p><a class="cta" href="#">Start writing</a></main>'), "text/html");
	}
	if (host === "ledger-mcp.test") {
		return send(res, 200, page("Ledger MCP server: your accounts for any agent",
			'<meta property="og:title" content="Ledger MCP server"><meta property="og:description" content="Read and reconcile your bookkeeping from any MCP client."><meta property="og:site_name" content="Ledger MCP">',
			'<header>Ledger MCP</header><main><h1>Your books, for any agent</h1><p>An MCP server that reads and reconciles your bookkeeping from Claude, Cursor or any MCP client.</p><a class="cta" href="#">Install the server</a></main>'), "text/html");
	}
	if (url.pathname.startsWith("/pictures/")) return send(res, 200, picture(url.pathname), "image/svg+xml");
	if (url.pathname === "/device") {
		state.approved = true; // The stand-in for approving the code on the website.
		return send(res, 200, page("Approve sign-in", "", "<main><h1>Device approved</h1><p>You can close this tab.</p></main>"), "text/html");
	}
	return send(res, 200, page("Update Night", "", "<main><h1>Update Night</h1></main>"), "text/html");
}

async function listen(handler, port) {
	const server = createServer((req, res) => void Promise.resolve(handler(req, res)).catch(() => send(res, 500, {})));
	await new Promise((done) => server.listen(port, "127.0.0.1", done));
	servers.push(server);
}

/** Saves a light and a dark screenshot of the page when SHOTS_DIR is set. */
async function shoot(target, name) {
	if (!SHOTS_DIR) return;
	for (const scheme of ["light", "dark"]) {
		await target.emulateMedia({ colorScheme: scheme });
		await target.waitForTimeout(150);
		await target.screenshot({ path: join(SHOTS_DIR, `${name}-${scheme}.png`) });
	}
	await target.emulateMedia({ colorScheme: "light" });
}

async function openPage(url, viewport = { width: 1280, height: 800 }) {
	const tab = await context.newPage();
	tab.setDefaultTimeout(10_000);
	await tab.setViewportSize(viewport);
	tab.on("pageerror", (error) => process.stderr.write(`page error on ${url}: ${error.message}\n`));
	await tab.goto(url);
	return tab;
}

/** The newest tab id, which is the page just opened. Needs no tabs permission. */
async function newestTabId() {
	return worker.evaluate(async () => Math.max(...(await chrome.tabs.query({})).map((t) => t.id ?? -1)));
}

async function until(check, what) {
	for (let i = 0; i < 100; i++) {
		if (check()) return;
		await new Promise((done) => setTimeout(done, 100));
	}
	assert.fail(`Timed out waiting: ${what}`);
}

const section = (tab, name) => tab.getByRole("navigation", { name: "Sections" }).getByRole("button", { exact: true, name });
const popup = (tabId) =>
	openPage(`chrome-extension://${extensionId}/popup.html${tabId ? `?tab=${tabId}` : ""}`, { width: 380, height: 600 });
const card = (tab) => tab.locator("#un-page-card-host");

before(async () => {
	const manifest = JSON.parse(await readFile(join(buildRoot, "manifest.json"), "utf8"));
	assert.ok(
		manifest.host_permissions.includes("http://127.0.0.1/*"),
		"Build with WXT_API_URL and WXT_WEB_URL set to the stand-in first (bun run test:browser)."
	);
	if (SHOTS_DIR) await mkdir(SHOTS_DIR, { recursive: true });
	if (STORE_DIR) await mkdir(STORE_DIR, { recursive: true });
	await listen(api, API_PORT);
	await listen(web, WEB_PORT);
	const profile = await mkdtemp(join(tmpdir(), "un-ext-"));
	context = await chromium.launchPersistentContext(profile, {
		channel: "chromium",
		headless: true,
		args: [
			`--disable-extensions-except=${buildRoot}`,
			`--load-extension=${buildRoot}`,
			"--host-resolver-rules=MAP *.test 127.0.0.1",
			"--no-sandbox",
		],
	});
	worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
	extensionId = new URL(worker.url()).host;
});

after(async () => {
	await context?.close();
	for (const server of servers) server.close();
});

const newTab = { state, shoot, openPage, until, worker: () => worker, extensionId: () => extensionId };

describe("Update Night extension, loaded unpacked", () => {
	signedOutNewTab(newTab);

	it("signs in with the device code approved on the website", async () => {
		const tab = await popup();
		await tab.getByRole("button", { name: "Sign in", exact: true }).waitFor();
		await shoot(tab, "popup-signed-out");
		const device = context.waitForEvent("page");
		await tab.getByRole("button", { name: "Sign in", exact: true }).click();
		assert.equal(new URL((await device).url()).pathname, "/device");
		await tab.getByRole("navigation", { name: "Sections" }).waitFor({ timeout: 15_000 });
		const stored = await worker.evaluate(() => chrome.storage.local.get("un_token"));
		assert.equal(stored.un_token, TOKEN);
		await tab.close();
	});

	it("shows the card on a listed page, marks the toolbar button, and saves from the card", async () => {
		const tab = await openPage(LISTED);
		const tabId = await newestTabId();
		await card(tab).getByText("On Update Night").first().waitFor();
		await card(tab).locator(".name", { hasText: "Inkpad" }).waitFor();
		const open = card(tab).getByRole("link", { name: "Open on Update Night" });
		assert.equal(await open.getAttribute("href"), `${WEB}/tools/inkpad`);
		assert.equal(await worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId), "On");
		await shoot(tab, "page-card");
		await card(tab).getByRole("button", { name: "Add to Saved" }).click();
		await until(() => state.items.length === 1, "the card save reaches Saved");
		assert.equal(state.items[0].source, "context-page");
		assert.equal(state.items[0].entryId, inkpad._id);
		await tab.close();
	});

	it("fits the card on a phone-width window", async () => {
		const tab = await openPage(LISTED, { width: 390, height: 844 });
		const box = card(tab).locator(".card");
		await box.waitFor();
		const rect = await box.boundingBox();
		assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= 390, `card inside the window: ${JSON.stringify(rect)}`);
		await shoot(tab, "page-card-390");
		await tab.close();
	});

	it("keeps local and unlisted pages to itself", async () => {
		const before = state.requests.filter((r) => r.path === "/api/entries/lookup").length;
		const local = await openPage(`${WEB}/`);
		await local.waitForTimeout(800);
		assert.equal(state.requests.filter((r) => r.path === "/api/entries/lookup").length, before);
		assert.equal(await card(local).count(), 0);
		await local.close();
		const unlisted = await openPage(UNLISTED);
		await unlisted.waitForTimeout(800);
		assert.equal(await card(unlisted).count(), 0);
		await unlisted.close();
		const lookups = state.requests.filter((r) => r.path === "/api/entries/lookup" && r.method === "POST");
		assert.ok(lookups.length > 0);
		assert.ok(lookups.every((r) => r.auth === null), "page checks go without the sign-in");
		assert.ok(lookups.every((r) => r.body.urls.every((u) => !u.includes("?") && !u.includes("#"))));
	});

	it("suggests an unlisted page for the directory", async () => {
		const target = await openPage(UNLISTED);
		const tab = await popup(await newestTabId());
		await tab.getByRole("button", { name: /Suggest it for Update Night/ }).click();
		await tab.getByText("Suggest for Update Night").waitFor();
		assert.equal(await tab.getByRole("radio", { name: "MCP server" }).isChecked(), true);
		await tab.getByLabel("Why is it useful? (optional)").fill("Lets an agent reconcile my books.");
		await shoot(tab, "popup-suggest");
		await tab.getByRole("button", { name: "Send suggestion" }).click();
		await tab.getByText("Thanks. Your suggestion is in.").waitFor();
		const sent = state.toolRequests[0];
		assert.deepEqual(
			{ url: sent.url, kind: sent.kind, name: sent.name, note: sent.note },
			{ url: UNLISTED, kind: "mcp", name: "Ledger MCP", note: "Lets an agent reconcile my books." }
		);
		await shoot(tab, "popup-suggest-sent");
		await tab.close();
		await target.close();
	});

	it("keeps what was typed when the popup closes, and reads pasted tags one by one", async () => {
		const target = await openPage(UNLISTED);
		const targetId = await newestTabId();
		const first = await popup(targetId);
		await first.getByPlaceholder("Add a note, only you see it").fill("Read before Friday");
		await first.getByLabel("Add a tag, then press Enter").evaluate((field) => {
			const clipboardData = new DataTransfer();
			clipboardData.setData("text/plain", "ai, books");
			field.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
		});
		await first.getByRole("button", { name: "Remove tag books" }).waitFor();
		await first.waitForTimeout(300);
		await first.close();
		const second = await popup(targetId);
		await second.getByRole("button", { name: "Remove tag ai" }).waitFor();
		assert.equal(await second.getByPlaceholder("Add a note, only you see it").inputValue(), "Read before Friday");
		await second.close();
		await target.close();
	});

	popupCases({ newestTabId, openPage, popup, state, unlisted: UNLISTED });

	it("saves a page from the popup with a tag and a folder", async () => {
		const target = await openPage(UNLISTED);
		const tab = await popup(await newestTabId());
		await tab.getByLabel("Title", { exact: true }).waitFor();
		assert.match(await tab.getByLabel("Title", { exact: true }).inputValue(), /Ledger MCP/);
		await tab.getByLabel("Add a tag, then press Enter").fill("finance");
		await tab.getByLabel("Add a tag, then press Enter").press("Enter");
		const folder = tab.getByRole("combobox", { name: "Folder" });
		await folder.click();
		await tab.getByRole("option", { name: "No folder", selected: true }).waitFor();
		await shoot(tab, "popup-save-folders");
		// Escape closes the menu, not the popup; the keys pick as well.
		await tab.keyboard.press("Escape");
		await tab.getByRole("listbox").waitFor({ state: "detached" });
		await folder.press("ArrowDown");
		await tab.keyboard.press("ArrowDown");
		await tab.keyboard.press("Enter");
		assert.equal(await folder.getAttribute("data-value"), "f-1");
		assert.equal(await tab.locator("select").count(), 0);
		await shoot(tab, "popup-save");
		await tab.locator("button.sv-save").click();
		await tab.getByText("Added to Saved").waitFor();
		const saved = state.items.at(-1);
		assert.equal(saved.source, "popup");
		assert.deepEqual(saved.tags.includes("finance"), true);
		assert.equal(saved.folderId, "f-1");
		await shoot(tab, "popup-saved");
		await tab.close();
		await target.close();
	});

	it("lists the private saves and searches the directory", async () => {
		const tab = await popup();
		await section(tab, "Saved").click();
		await tab.getByText("Inkpad").first().waitFor();
		await tab.getByText(/Ledger MCP/).first().waitFor();
		await shoot(tab, "popup-library");
		state.bookmarks = [{ _id: "save-9", createdAt: new Date().toISOString(), entryId: newTools[0] }];
		await tab.getByPlaceholder("Search your saves").press("Enter");
		await tab.getByRole("link", { name: new RegExp(newTools[0].name) }).waitFor();
		state.bookmarks = [];
		await section(tab, "Search").click();
		await tab.getByPlaceholder("Search tools, skills and MCPs").fill("writing");
		await tab.getByPlaceholder("Search tools, skills and MCPs").press("Enter");
		await tab.getByText("Inkpad").first().waitFor();
		await tab.getByRole("button", { name: "Remove Inkpad from Saved", exact: true }).waitFor();
		await shoot(tab, "popup-search");
		await tab.close();
	});

	signedInNewTab(newTab);

	it("turns the card off and back on from the options page", async () => {
		const options = await openPage(`chrome-extension://${extensionId}/options.html`);
		await options.getByText(user.email).waitFor();
		const toggle = options.getByRole("switch", { name: 'Show "On Update Night"' });
		assert.equal(await toggle.getAttribute("aria-checked"), "true");
		await shoot(options, "options");
		await toggle.click();
		await options.waitForFunction(() => document.querySelector("#opt-card")?.getAttribute("aria-checked") === "false");
		const off = await openPage(LISTED);
		await off.waitForTimeout(1000);
		assert.equal(await card(off).count(), 0);
		await off.close();
		await toggle.click();
		const on = await openPage(LISTED);
		await card(on).locator(".name", { hasText: "Inkpad" }).waitFor();
		await on.close();
		await options.close();
	});

	it("writes the store images", { skip: !STORE_DIR || !SHOTS_DIR }, async () => {
		// A real listed site with its real directory entry when the network allows, else the test page.
		const real = await openPage("https://camoubrowser.com/").catch(() => null);
		const realCard = real && (await card(real).getByText("On Update Night").first().waitFor({ timeout: 15_000 }).then(() => true, () => false));
		const site = realCard ? real : await openPage(LISTED);
		const siteId = await newestTabId();
		await card(site).getByText("On Update Night").first().waitFor();
		const unlisted = await openPage(UNLISTED);
		const options = await openPage(`chrome-extension://${extensionId}/options.html`);
		await options.getByText(user.email).waitFor();
		const frame = await openPage("about:blank");
		const b64 = async (target) => (await target.screenshot()).toString("base64");
		const fromShots = async (name) => (await readFile(join(SHOTS_DIR, `${name}.png`))).toString("base64");
		const logo = (await readFile(join(buildRoot, "logo.svg"))).toString("base64");
		const compose = async (file, bg, front, scheme) => {
			const edge = scheme === "dark" ? "#333" : "#d4d4d4";
			await frame.setContent(`<body style="margin:0;width:1280px;height:800px;overflow:hidden;position:relative">
<img src="data:image/png;base64,${bg}" style="position:absolute;inset:0;width:1280px;height:800px">
${front ? `<img src="data:image/png;base64,${front}" style="position:absolute;top:16px;right:28px;width:380px;border-radius:12px;border:1px solid ${edge};box-shadow:0 16px 48px rgba(0,0,0,.28)">` : ""}</body>`);
			await frame.screenshot({ path: join(STORE_DIR, file) });
		};
		for (const scheme of ["light", "dark"]) {
			for (const target of [site, unlisted, options]) await target.emulateMedia({ colorScheme: scheme });
			await site.waitForTimeout(300);
			const siteBg = await b64(site);
			const pop = await popup(siteId);
			await pop.emulateMedia({ colorScheme: scheme });
			await pop.locator("button.sv-save").or(pop.getByText("Already in Saved")).first().waitFor();
			await pop.waitForTimeout(300);
			const savePop = await b64(pop);
			await pop.close();
			await compose(`store-1-save-${scheme}.png`, siteBg, savePop, scheme);
			await compose(`store-2-card-${scheme}.png`, siteBg, null, scheme);
			await compose(`store-3-suggest-${scheme}.png`, await b64(unlisted), await fromShots(`popup-suggest-${scheme}`), scheme);
			await compose(`store-4-library-${scheme}.png`, siteBg, await fromShots(`popup-library-${scheme}`), scheme);
			await options.screenshot({ path: join(STORE_DIR, `store-5-options-${scheme}.png`) });
		}
		// Small promo tile (440x280) and marquee (1400x560), in the site's black and white.
		for (const [file, width, height, size] of [["promo-small-440x280.png", 440, 280, 1], ["promo-marquee-1400x560.png", 1400, 560, 2.4]]) {
			await frame.setViewportSize({ width, height });
			await frame.setContent(`<body style="margin:0;width:${width}px;height:${height}px;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#fafafa;font-family:system-ui,sans-serif">
<div style="display:flex;flex-direction:column;align-items:center;gap:${14 * size}px;text-align:center">
<div style="display:flex;align-items:center;gap:${12 * size}px"><span style="display:inline-flex;padding:${6 * size}px;border-radius:${10 * size}px;background:#fafafa"><img src="data:image/svg+xml;base64,${logo}" width="${32 * size}" height="${32 * size}"></span>
<span style="font-size:${30 * size}px;font-weight:650;letter-spacing:-0.02em">Update Night</span></div>
<div style="font-size:${16 * size}px;color:#a3a3a3;max-width:${360 * size}px;line-height:1.35">Save any page, privately. See when a site is on Update Night.</div></div></body>`);
			await frame.screenshot({ path: join(STORE_DIR, file) });
		}
		for (const target of [frame, options, unlisted, site]) await target.close();
		if (real && real !== site) await real.close();
		process.stdout.write(`store images: ${realCard ? "camoubrowser.com (live entry)" : "test page"}\n`);
	});
});
