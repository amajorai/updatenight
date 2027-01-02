// The new tab page's part of extension.browser.mjs: what the stand-in API
// answers for it, and the cases, once signed out and once signed in.

import assert from "node:assert/strict";
import { it } from "node:test";
import { WEB } from "./ports.mjs";

const hoursAgo = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

export const stories = [
	["A small lab opens its speech model", "The weights and the training notes are free to use, also for paid products.", "The Paper", 1],
	["Code editors agree on one format for agent rules", "One file now works in five editors.", "Dev Daily", 3],
	["Chip maker moves its AI cards to a yearly release", "", "Market Wire", 5],
	["Browser makers publish a draft for on-device models", "", "Web Weekly", 9],
	["Hospitals test a model that writes discharge letters", "", "Health Desk", 26],
	["Researchers measure how often assistants change their answers when somebody pushes back on them", "", "The Paper", 50],
].map(([title, summary, sourceName, hours], n) => ({
	_id: `news-${n}`,
	title,
	summary,
	sourceName,
	sourceUrl: `${WEB}/story-${n}`,
	postedAt: hoursAgo(hours),
	category: "models",
	sentiment: "neutral",
	image: n === 3 ? null : `${WEB}/pictures/${n}.svg`,
}));

export const newTools = [
	["Papertrail", "Turns a folder of PDFs into notes you can search."],
	["Loomwork", "Draws a diagram from the code in your repository."],
	["Quietcast", "Removes background noise from a recording in one step."],
	["Fieldnotes", "Keeps interview notes and links them to the audio."],
	["Tidyform", "Fills long web forms from a spreadsheet."],
].map(([name, tagline], n) => ({
	_id: `tool-${n}`,
	kind: "tool",
	slug: name.toLowerCase(),
	name,
	tagline,
	categories: ["Writing"],
	homepageUrl: `${WEB}/`,
	ogImage: n === 4 ? null : `${WEB}/pictures/${n + 6}.svg`,
	logo: null,
}));

/** A plain picture for a story or a tool. */
export function picture(path) {
	const n = Number(/\d+/.exec(path)?.[0] ?? 0);
	const hue = (n * 47) % 360;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><path fill="hsl(${hue} 30% 72%)" d="M0 0h320v180H0z"/><circle cx="${90 + n * 14}" cy="96" r="52" fill="hsl(${hue} 34% 42%)"/></svg>`;
}

const FEED_PATHS = ["/api/news", "/api/entries"];
const FEED_KEY = "un_newtab_feed";

/** What the browser tells a page when the person comes back to its tab. */
const comeBack = (tab) => tab.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

function helpers({ state, shoot, openPage, extensionId }) {
	return {
		open: (size = { width: 1440, height: 900 }) => openPage(`chrome-extension://${extensionId()}/newtab.html`, size),
		search: (tab) => tab.getByRole("searchbox", { name: "Search tools and news on Update Night" }),
		heading: (tab, name) => tab.getByRole("heading", { name, exact: true }),
		asks: (path) => state.requests.filter((r) => r.path === path && r.method !== "OPTIONS"),
		/** The three widths: nothing may be wider than the window. */
		async sizes(tab, name) {
			for (const [width, height] of [[1440, 900], [820, 1180], [390, 1700]]) {
				await tab.setViewportSize({ width, height });
				const wide = await tab.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
				assert.ok(wide <= 0, `${name} at ${width}: ${wide}px too wide`);
				await shoot(tab, `${name}-${width}`);
			}
			await tab.setViewportSize({ width: 1440, height: 900 });
		},
	};
}

export function signedOutNewTab(env) {
	const { state, shoot, openPage, extensionId, worker, until } = env;
	const { open, search, heading, asks, sizes } = helpers(env);
	const ageFeed = () =>
		worker().evaluate(async (key) => {
			const { [key]: feed } = await chrome.storage.local.get(key);
			await chrome.storage.local.set({ [key]: { ...feed, at: feed.at - 3 * 60 * 60 * 1000 } });
		}, FEED_KEY);

	it("shows news and new tools on a new tab, signed out, and leaves the focus alone", async () => {
		const tab = await openPage("chrome://newtab/", { width: 1440, height: 900 });
		assert.equal(await tab.evaluate(() => location.href), `chrome-extension://${extensionId()}/newtab.html`);
		await heading(tab, stories[0].title).waitFor();
		await tab.getByRole("link", { name: /Papertrail/ }).waitFor();
		await tab.getByText("Sign in to see your saves here.").waitFor();
		assert.equal(await tab.evaluate(() => document.activeElement === document.body), true, "the page takes no focus");
		assert.equal(await tab.locator(".nt-story").first().getAttribute("href"), stories[0].sourceUrl);
		await tab.waitForFunction(() => document.querySelector("img.nt-story-picture")?.naturalWidth > 0);
		for (const path of FEED_PATHS) {
			assert.ok(asks(path).length > 0 && asks(path).every((r) => r.auth === null), `${path} goes without the sign-in`);
		}
		assert.equal(asks("/api/me/library/items").length, 0);
		await sizes(tab, "newtab-signed-out");
		await tab.close();
	});

	it("shows the last feed when the API fails or the network is gone, and refreshes after", async () => {
		const before = asks("/api/news").length;
		const again = await open();
		await heading(again, stories[0].title).waitFor();
		await again.waitForTimeout(400);
		assert.equal(asks("/api/news").length, before, "a feed of a moment ago is not asked for again");
		await again.close();

		await ageFeed();
		state.down = true;
		const tab = await open();
		await tab.getByText("The feed could not refresh.").waitFor();
		await tab.getByText("This is the feed from 3h ago.").waitFor();
		await heading(tab, stories[0].title).waitFor();
		await shoot(tab, "newtab-stale");
		await tab.context().setOffline(true);
		await tab.getByRole("button", { name: "Try again" }).click();
		await tab.getByText("You are offline.").waitFor();
		state.down = false;
		await tab.context().setOffline(false);
		await tab.getByText("You are offline.").waitFor({ state: "detached" });
		await tab.close();
	});

	it("keeps its shape while loading, and offers a retry when nothing is stored", async () => {
		await worker().evaluate((key) => chrome.storage.local.remove(key), FEED_KEY);
		let release;
		state.hold = new Promise((done) => {
			release = done;
		});
		const tab = await open();
		await tab.getByRole("status", { name: "Loading news" }).waitFor();
		const place = async () => (await tab.locator(".nt-stories > *").nth(3).boundingBox()).y;
		const loading = await place();
		await shoot(tab, "newtab-loading");
		release();
		state.hold = null;
		await heading(tab, stories[0].title).waitFor();
		const moved = Math.abs((await place()) - loading);
		assert.ok(moved < 40, `the fourth story moved ${moved}px when the news came`);
		await tab.close();

		await worker().evaluate((key) => chrome.storage.local.remove(key), FEED_KEY);
		state.down = true;
		const failed = await open();
		await failed.getByText("News could not load.").waitFor();
		await shoot(failed, "newtab-error");
		state.down = false;
		await failed.getByRole("button", { name: "Try again" }).first().click();
		await heading(failed, stories[0].title).waitFor();
		await failed.close();
	});

	it("searches tools and news from the keyboard", async () => {
		const tab = await open();
		await heading(tab, stories[0].title).waitFor();
		await tab.keyboard.press("/");
		await tab.keyboard.type("voice notes");
		assert.equal(await search(tab).inputValue(), "voice notes");
		await tab.waitForTimeout(300);
		assert.equal(asks("/api/search").length, 0, "nothing is sent while typing");
		await tab.keyboard.press("Enter");
		const found = tab.getByRole("region", { name: "Directory", exact: true });
		await found.getByRole("link", { name: /Inkpad/ }).waitFor();
		await tab.getByRole("region", { name: "News" }).getByText(stories[1].title).waitFor();
		assert.equal(await tab.getByText(stories[0].title).isVisible(), false, "the feed makes room for the results");
		assert.equal(asks("/api/search").at(-1).body.q, "voice notes");
		const all = tab.getByRole("link", { name: "See all results on Update Night" });
		assert.equal(await all.getAttribute("href"), `${WEB}/search?q=voice%20notes`);
		await sizes(tab, "newtab-search");

		await tab.reload();
		await found.getByRole("link", { name: /Inkpad/ }).waitFor();
		state.down = true;
		await search(tab).press("Enter");
		await tab.getByText("Search results could not load.").waitFor();
		await shoot(tab, "newtab-search-error");
		state.down = false;
		await tab.getByRole("button", { name: "Try again" }).click();
		await found.getByRole("link", { name: /Inkpad/ }).waitFor();
		await search(tab).press("Escape");
		await heading(tab, stories[0].title).waitFor();
		assert.equal(await search(tab).inputValue(), "");
		await tab.close();
	});

	it("is used with the keys alone", async () => {
		const tab = await open();
		await heading(tab, stories[0].title).waitFor();
		await tab.getByRole("link", { name: /Papertrail/ }).waitFor();
		const chosen = () => tab.evaluate(() => document.activeElement?.textContent ?? "");
		const isChosen = async (words, after) => assert.ok((await chosen()).includes(words), `${after} chooses "${words}", not "${await chosen()}"`);

		await tab.keyboard.press("ArrowDown");
		assert.equal(await tab.evaluate(() => document.activeElement === document.body), true, "an arrow scrolls until an item is chosen");
		await tab.keyboard.press("j");
		await isChosen(stories[0].title, "J");
		await shoot(tab, "newtab-keys-chosen");
		await tab.keyboard.press("j");
		await isChosen(stories[1].title, "J again");
		await tab.keyboard.press("ArrowDown");
		await isChosen(stories[2].title, "the down arrow");
		await tab.keyboard.press("k");
		await isChosen(stories[1].title, "K");
		await tab.keyboard.press("ArrowRight");
		assert.equal(await tab.evaluate(() => document.activeElement?.className), "lib-item", "the right arrow goes to the tools");
		await tab.keyboard.press("ArrowLeft");
		assert.match(await tab.evaluate(() => document.activeElement?.className ?? ""), /nt-story/);

		const opened = tab.context().waitForEvent("page");
		await tab.keyboard.press("ControlOrMeta+Enter");
		const other = await opened;
		await other.waitForURL(/\/story-/);
		await other.close();
		await tab.bringToFront();

		await tab.keyboard.press("?");
		const list = tab.getByRole("dialog", { name: "Keyboard shortcuts" });
		await list.getByText("Next item").waitFor();
		await sizes(tab, "newtab-keys");
		await tab.keyboard.press("j");
		assert.equal(await list.evaluate((node) => node.contains(document.activeElement)), true, "the list keeps the keys");
		await tab.keyboard.press("?");
		await list.waitFor({ state: "detached" });
		assert.match(await tab.evaluate(() => document.activeElement?.className ?? ""), /nt-story/, "the chosen item is chosen again");
		await tab.getByRole("button", { name: "Keyboard shortcuts" }).click();
		await list.waitFor();
		await tab.keyboard.press("Escape");
		await list.waitFor({ state: "detached" });

		await tab.keyboard.press("/");
		await tab.keyboard.type("voice j k ? /");
		assert.equal(await search(tab).inputValue(), "voice j k ? /", "the keys are only letters while typing");
		await tab.keyboard.press("Enter");
		await tab.getByRole("link", { name: /Inkpad/ }).waitFor();
		await tab.keyboard.press("ArrowDown");
		await isChosen("Inkpad", "the down arrow in the search");
		await tab.keyboard.press("ArrowUp");
		assert.equal(await search(tab).evaluate((node) => node === document.activeElement), true, "above the first result is the search");
		await tab.keyboard.press("ArrowDown");
		await tab.keyboard.press("Escape");
		await heading(tab, stories[0].title).waitFor();
		assert.equal(await search(tab).inputValue(), "");

		await search(tab).blur();
		await tab.keyboard.press("g");
		await tab.keyboard.press("n");
		await tab.waitForURL(`${WEB}/news`);
		await tab.close();
	});

	it("runs a search again by itself when the network is back", async () => {
		const tab = await open();
		await heading(tab, stories[0].title).waitFor();
		await tab.context().setOffline(true);
		await search(tab).fill("voice notes");
		await search(tab).press("Enter");
		await tab.getByText("You are offline. Search results will show here").waitFor();
		await tab.context().setOffline(false);
		await tab.getByRole("link", { name: /Inkpad/ }).waitFor();
		await tab.close();
	});

	it("keeps a long search without results inside the window", async () => {
		const tab = await open();
		await heading(tab, stories[0].title).waitFor();
		for (const address of ["**/api/search", "**/api/news?**"]) {
			await tab.route(address, (route) => route.fulfill({ json: { items: [], total: 0 } }));
		}
		await search(tab).fill("w".repeat(160));
		await search(tab).press("Enter");
		await tab.getByText("Nothing found for").waitFor();
		await sizes(tab, "newtab-search-none");
		await tab.close();
	});

	it("asks for the feed again when the person comes back to a tab left open", async () => {
		const tab = await open();
		await heading(tab, stories[0].title).waitFor();
		const before = asks("/api/news").length;
		await comeBack(tab);
		await tab.waitForTimeout(400);
		assert.equal(asks("/api/news").length, before, "not for a feed of a moment ago");
		await tab.evaluate(() => {
			const now = Date.now;
			Date.now = () => now() + 31 * 60 * 1000;
		});
		await comeBack(tab);
		await until(() => asks("/api/news").length === before + 1, "the feed is asked for again");
		await tab.close();
	});
}

export function signedInNewTab(env) {
	const { state, shoot, openPage, extensionId, worker, until } = env;
	const { open, heading, sizes } = helpers(env);

	it("shows the newest saves on a new tab, and says so when there are none", async () => {
		const tab = await open();
		const saves = tab.getByRole("region", { name: "Your saves" });
		await saves.getByRole("link", { name: /Ledger MCP/ }).waitFor();
		await saves.getByRole("link", { name: /Inkpad/ }).waitFor();
		await saves.getByRole("link", { name: "Open Saved" }).waitFor();
		await sizes(tab, "newtab-signed-in");
		await tab.close();

		const kept = state.items;
		state.items = [];
		const empty = await open();
		await empty.getByText("No saves yet.").waitFor();
		await shoot(empty, "newtab-no-saves");
		state.down = true;
		await empty.reload();
		await empty.getByText("Your saves could not load.").waitFor();
		state.down = false;
		state.items = kept;
		await empty.getByRole("region", { name: "Your saves" }).getByRole("button", { name: "Try again" }).click();
		await empty.getByRole("link", { name: /Ledger MCP/ }).waitFor();
		await empty.close();
	});

	it("keeps the tools in place while the saves load", async () => {
		const tab = await open();
		await tab.getByRole("link", { name: /Ledger MCP/ }).waitFor();
		await tab.route("**/api/me/library/items?**", async (route) => {
			await new Promise((done) => setTimeout(done, 900));
			await route.continue();
		});
		await tab.reload();
		await heading(tab, stories[0].title).waitFor();
		await tab.getByRole("status", { name: "Loading your saves" }).waitFor();
		const place = async () => (await heading(tab, "New tools").boundingBox()).y;
		const loading = await place();
		await tab.getByRole("link", { name: /Ledger MCP/ }).waitFor();
		const moved = Math.abs((await place()) - loading);
		assert.ok(moved < 8, `the tools moved ${moved}px when the saves came`);
		await tab.close();
	});

	it("follows saves and a sign-out made in another tab", async () => {
		const tab = await open();
		const saves = tab.getByRole("region", { name: "Your saves" });
		await saves.getByRole("link", { name: /Ledger MCP/ }).waitFor();
		const kept = state.items;
		state.items = [...kept, { ...kept[0], _id: "item-elsewhere", title: "Saved in another tab" }];
		await comeBack(tab);
		await saves.getByRole("link", { name: /Saved in another tab/ }).waitFor();
		state.items = kept;

		const signIn = await worker().evaluate(() => chrome.storage.local.get(["un_token", "un_user"]));
		await worker().evaluate(() => chrome.storage.local.remove(["un_token", "un_user"]));
		await comeBack(tab);
		await saves.getByText("Sign in to see your saves here.").waitFor();
		assert.equal(await saves.getByRole("link").count(), 0, "no save stays on the page");
		await tab.close();
		await worker().evaluate((stored) => chrome.storage.local.set(stored), signIn);
	});

	it("hands new tabs back to the browser from the options page", async () => {
		const options = await openPage(`chrome-extension://${extensionId()}/options.html`);
		const toggle = options.getByRole("switch", { name: "Update Night on new tabs" });
		const isStored = (value) =>
			options.waitForFunction(async (on) => (await chrome.storage.local.get("un_settings")).un_settings?.newTab === on, value);
		assert.equal(await toggle.getAttribute("aria-checked"), "true");
		await toggle.scrollIntoViewIfNeeded();
		await shoot(options, "options-new-tabs");
		await toggle.click();
		await isStored(false);
		const own = await options.context().newPage();
		// The page sends its tab on while it loads, which ends this goto early.
		await own.goto("chrome://newtab/").catch(() => undefined);
		await until(() => own.url().startsWith("chrome://new-tab-page"), "Chrome's own new tab page opens");
		await own.close();
		await toggle.click();
		await isStored(true);
		const ours = await openPage("chrome://newtab/");
		await heading(ours, stories[0].title).waitFor();
		await ours.close();
		await options.close();
	});
}
