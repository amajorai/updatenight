// Loads the Firefox build in a real Firefox, and walks the new tab page as a
// person does: the page on a new tab, the keys, a search, the sign-in on the
// website and the saves after it. The rest of the extension is the same code
// as in Chromium, where extension.browser.mjs walks all of it.
//
// Playwright cannot load an add-on into Firefox, so this speaks WebDriver to
// geckodriver, which GitHub's machines have next to Firefox. Run it with
// `bun run test:firefox`. Without geckodriver it is left out, but never on CI.
// SHOTS_DIR=<dir> saves screenshots, light and dark.

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { after, before, describe, it } from "node:test";
import { stories } from "./newtab-cases.mjs";
import { WEB } from "./ports.mjs";
import { startStandIn, state, stopStandIn } from "./stand-in.mjs";

const buildRoot = resolve(import.meta.dirname, "../.output/firefox-mv3");
const SHOTS_DIR = process.env.SHOTS_DIR;
const DRIVER_PORT = 47813;
const DRIVER = `http://127.0.0.1:${DRIVER_PORT}`;
const ADDON = "extension@updatenight.com";
/** Firefox gives each add-on an address by chance, unless it is set before. */
const ADDRESS = "5b2f9a5e-0d6c-4f0e-9d8a-1c1c4a0f7a11";
const NEW_TAB = `moz-extension://${ADDRESS}/newtab.html`;
/** WebDriver's names for the keys that type nothing. */
const KEY = { ctrl: "\uE009", down: "\uE015", enter: "\uE007", escape: "\uE00C", up: "\uE013" };

const missing = spawnSync("geckodriver", ["--version"]).error !== undefined && !process.env.CI;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

let driver;
let session;

async function command(method, path, body) {
	const res = await fetch(`${DRIVER}${path}`, {
		method,
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
		signal: AbortSignal.timeout(60_000),
	});
	const { value } = await res.json();
	if (!res.ok) throw new Error(`${method} ${path}: ${value?.error}: ${value?.message}`);
	return value;
}

const go = (method, path, body) => command(method, `/session/${session}${path}`, body);
/** Runs `script` as a function body in the page. */
const run = (script, ...args) => go("POST", "/execute/sync", { script, args });
const open = (url) => go("POST", "/url", { url });
const address = () => go("GET", "/url");

/** Presses keys one after the other, or together with `held` down. */
async function press(keys, held) {
	const strokes = [...keys].flatMap((value) => [{ type: "keyDown", value }, { type: "keyUp", value }]);
	const actions = held ? [{ type: "keyDown", value: held }, ...strokes, { type: "keyUp", value: held }] : strokes;
	await go("POST", "/actions", { actions: [{ type: "key", id: "keyboard", actions }] });
}

async function until(check, what) {
	let last;
	for (let i = 0; i < 100; i++) {
		last = await check().catch((error) => error.message);
		if (last === true) return;
		await pause(100);
	}
	assert.fail(`Timed out waiting: ${what} (last: ${last})`);
}

const sees = (words) =>
	until(() => run("return document.body.innerText.includes(arguments[0])", words), `the page says "${words}"`);
const focusHas = (words) =>
	until(() => run("return (document.activeElement?.textContent ?? '').includes(arguments[0])", words), `"${words}" is chosen`);

/**
 * Opens a tab with Firefox's own "New tab". A driver that goes to about:newtab
 * gets Firefox's page, also when an add-on has its own.
 */
async function openTabAsPerson() {
	const before = await go("GET", "/window/handles");
	await go("POST", "/moz/context", { context: "chrome" });
	await run("document.getElementById('cmd_newNavigatorTab').doCommand()");
	await go("POST", "/moz/context", { context: "content" });
	let handle;
	await until(async () => {
		handle = (await go("GET", "/window/handles")).find((one) => !before.includes(one));
		return handle !== undefined;
	}, "a new tab");
	await go("POST", "/window", { handle });
}

async function shoot(name) {
	if (!SHOTS_DIR) return;
	await writeFile(join(SHOTS_DIR, `firefox-${name}.png`), Buffer.from(await go("GET", "/screenshot"), "base64"));
}

async function startFirefox(dark = false) {
	const { sessionId, capabilities } = await command("POST", "/session", {
		capabilities: {
			alwaysMatch: {
				"moz:firefoxOptions": {
					args: ["-headless", "--width=1440", "--height=960"],
					prefs: {
						"extensions.webextensions.uuids": JSON.stringify({ [ADDON]: ADDRESS }),
						// The stand-in has no https; the store build talks only to https.
						"extensions.webextensions.default-content-security-policy.v3": "script-src 'self'",
						"layout.css.prefers-color-scheme.content-override": dark ? 0 : 1,
						"ui.systemUsesDarkTheme": dark ? 1 : 0,
					},
				},
			},
		},
	});
	session = sessionId;
	process.stdout.write(`Firefox ${capabilities.browserVersion}\n`);
	await go("POST", "/moz/addon/install", { path: buildRoot, temporary: true });
}

async function stopFirefox() {
	if (session) await command("DELETE", `/session/${session}`).catch(() => undefined);
	session = undefined;
}

before(async () => {
	if (missing) return;
	if (SHOTS_DIR) await mkdir(SHOTS_DIR, { recursive: true });
	await startStandIn();
	// Firefox opens its own pages and add-on pages to a driver only with system access.
	const args = ["--port", String(DRIVER_PORT), "--allow-system-access"];
	driver = spawn("geckodriver", args, { stdio: ["ignore", "ignore", "inherit"] });
	await until(async () => (await command("GET", "/status")).ready, "geckodriver is ready");
	await startFirefox();
});

after(async () => {
	await stopFirefox();
	driver?.kill();
	stopStandIn();
});

describe("Update Night in Firefox", { skip: missing && "geckodriver is not installed" }, () => {
	it("opens our page on a new tab, with the news and the tools", async () => {
		await openTabAsPerson();
		await sees(stories[0].title);
		await sees("Papertrail");
		await sees("Sign in to see your saves here.");
		assert.equal(await run("return location.href"), NEW_TAB);
		await until(() => run("return document.querySelector('img.nt-story-picture')?.naturalWidth > 0"), "the pictures load");
		const wide = await run("return document.documentElement.scrollWidth - document.documentElement.clientWidth");
		assert.ok(wide <= 0, `${wide}px too wide`);
		await shoot("newtab-signed-out-light");
	});

	it("works with the keys alone", async () => {
		await press("j");
		await focusHas(stories[0].title);
		await press("j");
		await focusHas(stories[1].title);
		await press("?");
		await until(() => run("return document.querySelector('dialog')?.open === true"), "the list of shortcuts is open");
		await shoot("newtab-keys-light");
		await press(KEY.escape);
		await until(() => run("return document.querySelector('dialog') === null"), "the list is closed");
		await focusHas(stories[1].title);

		await press("/");
		await press("voice notes");
		await press(KEY.enter);
		await sees("Inkpad");
		await press(KEY.down);
		await focusHas("Inkpad");
		await shoot("newtab-search-light");
		await press(KEY.escape);
		await sees(stories[0].title);
	});

	it("opens a story in a new tab with Ctrl and Enter, and in this one with Enter", async () => {
		await run("document.activeElement.blur()");
		const tabs = (await go("GET", "/window/handles")).length;
		await press("j");
		await focusHas(stories[0].title);
		await press(KEY.enter, KEY.ctrl);
		await until(async () => (await go("GET", "/window/handles")).length === tabs + 1, "a tab more");
		assert.equal(await address(), NEW_TAB, "the new tab page stays");
		await press(KEY.enter);
		await until(async () => (await address()) === stories[0].sourceUrl, "the story opens");
	});

	it("signs in on the website and shows the saves", async () => {
		state.items = [
			{
				_id: "item-1", canonicalUrl: null, cover: null, createdAt: new Date().toISOString(), entry: null, entryId: null,
				favicon: null, folder: null, folderId: null, imageUrl: null, note: "", private: true, selection: null,
				siteName: "Ledger MCP", tags: [], title: "Ledger MCP server", type: "mcp", updatedAt: new Date().toISOString(),
				url: `${WEB}/ledger`,
			},
		];
		await open(NEW_TAB);
		await sees("Sign in to see your saves here.");
		await run("[...document.querySelectorAll('button')].find((one) => one.textContent.trim() === 'Sign in').click()");
		await sees("Ledger MCP server");
		await sees("Open Saved");
		await shoot("newtab-signed-in-light");
	});

	it("says what is wrong when the server does not answer", async () => {
		state.down = true;
		await open(NEW_TAB);
		await sees("Your saves could not load.");
		state.down = false;
		await run("[...document.querySelectorAll('button')].find((one) => one.textContent.trim() === 'Try again').click()");
		await sees("Ledger MCP server");
	});

	it("follows the dark colours of the computer", async () => {
		await stopFirefox();
		await startFirefox(true);
		await open(NEW_TAB);
		await sees(stories[0].title);
		assert.equal(await run("return matchMedia('(prefers-color-scheme: dark)').matches"), true);
		await until(() => run("return document.querySelector('img.nt-story-picture')?.naturalWidth > 0"), "the pictures load");
		await shoot("newtab-signed-out-dark");
		await press("?");
		await until(() => run("return document.querySelector('dialog')?.open === true"), "the list of shortcuts is open");
		await shoot("newtab-keys-dark");
	});
});
