// Loads the built extension unpacked in Chromium and walks the 1.0 flows
// against a stand-in Update Night on this computer: sign in with the device
// code, the "On Update Night" card on a listed page, save from the card and
// from the popup, suggest a page, the private library, the options page, and
// the new tab page (its cases are in newtab-cases.mjs, more of the popup is
// in popup-cases.mjs, and harder pages to save are in page-cases.mjs).
//
// Run with `bun run test:chromium`, which builds with WXT_API_URL and
// WXT_WEB_URL pointing at the stand-in (stand-in.mjs). Firefox has its own
// walk in firefox.browser.mjs; `bun run test:browser` does both. Test pages live on *.test names that
// Chromium maps to 127.0.0.1, so they count as public pages.
// SHOTS_DIR=<dir> saves light and dark screenshots of each step.
// STORE_DIR=<dir> also writes the 1280x800 store images and the promo tile.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";
import { newTools, signedInNewTab, signedOutNewTab } from "./newtab-cases.mjs";
import { pageCases } from "./page-cases.mjs";
import { popupCases } from "./popup-cases.mjs";
import { WEB } from "./ports.mjs";
import { inkpad, LISTED, startStandIn, state, stopStandIn, TOKEN, UNLISTED, until, user } from "./stand-in.mjs";

const buildRoot = resolve(import.meta.dirname, "../.output/chrome-mv3");
const SHOTS_DIR = process.env.SHOTS_DIR;
const STORE_DIR = process.env.STORE_DIR;
let context;
let extensionId;
let worker;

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
	await startStandIn();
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
	stopStandIn();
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
	pageCases({ ...newTab, newestTabId, popup });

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
