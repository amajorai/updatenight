// Saves from pages that are harder than most, part of extension.browser.mjs: a
// site that goes on without a page load, an address that is too long, two pages
// with unsent words, and links that go away while the pointer is on them.
// The pages themselves are here too, and stand-in.mjs serves them.

import assert from "node:assert/strict";
import { it } from "node:test";
import { WEB_PORT } from "./ports.mjs";

const site = (name) => `http://${name}.test:${WEB_PORT}`;
const LISTED_LINK = `<a href="${site("inkpad")}/">Inkpad</a>`;
const TOO_LONG = "This address is too long. Saved keeps addresses of up to 2,048 characters. Nothing was saved.";
const longAddress = (path) => `${site("parcel")}${path}?code=${"a".repeat(2100)}`;

/** The head stays that of the first clip, as on a video site, and only the title of the tab changes. */
const clips = {
	title: "First clip - Reel",
	head: `<link rel="canonical" href="${site("reel")}/watch?v=1"><meta property="og:url" content="${site("reel")}/watch?v=1">
<meta property="og:title" content="First clip"><meta property="og:description" content="Words about the first clip.">
<meta property="og:image" content="${site("reel")}/pictures/first.svg"><meta property="og:site_name" content="Reel">`,
	main: `<main><h1>First clip</h1><a class="cta" href="/watch?v=2">Next clip</a></main>
<script>document.querySelector("a").addEventListener("click", (event) => {
	event.preventDefault();
	history.pushState(null, "", "/watch?v=2");
	document.title = "Second clip - Reel";
	document.querySelector("h1").textContent = "Second clip";
});</script>`,
};

/** One link goes away with the click on it, the other a moment after the pointer came. */
const garden = {
	title: "Garden of links",
	head: "",
	main: `<main><h1>Links</h1><p id="click">${LISTED_LINK}</p><p id="rest">${LISTED_LINK}</p></main>
<script>
document.querySelector("#click a").addEventListener("click", (event) => {
	event.preventDefault();
	event.currentTarget.parentElement.textContent = "The next page";
});
document.querySelector("#rest a").addEventListener("mouseenter", (event) => {
	const link = event.currentTarget;
	setTimeout(() => { link.parentElement.textContent = "Gone"; }, 1200);
});
</script>`,
};

const plain = (title, main = "") => ({ title, head: "", main: `<main><h1>${title}</h1>${main}</main>` });

/** The title, head and body of a page of these cases, by host. Undefined for every other host. */
export const casePages = {
	"reel.test": clips,
	"garden.test": garden,
	"parcel.test": plain("Parcel", `<a class="cta" href="${longAddress("/track")}">Track it</a>`),
	"quill.test": plain("Quill"),
	"loom.test": plain("Loom"),
};

/** Signed in, and the pages above are not saved yet. What is saved here is taken out again. */
export function pageCases({ extensionId, newestTabId, openPage, popup, shoot, state, until, worker }) {
	const saves = () => state.requests.filter((r) => r.method === "POST" && r.path === "/api/me/library/items");
	const noteOf = (tab) => tab.getByPlaceholder("Add a note, only you see it");
	const reasonOf = (tab) => tab.getByLabel("Why is it useful? (optional)");

	/** The popup keeps the words a moment after they were typed. */
	async function typeAndClose(tab, field, words) {
		await field.fill(words);
		await tab.waitForTimeout(300);
		await tab.close();
	}

	async function saveFromPopup(tabId) {
		const tab = await popup(tabId);
		await tab.locator("button.sv-save").click();
		await tab.getByText("Added to Saved").waitFor();
		await tab.close();
		return saves().at(-1).body;
	}

	async function openSuggest(tabId) {
		const tab = await popup(tabId);
		await tab.getByRole("button", { name: /Suggest it for Update Night/ }).click();
		await reasonOf(tab).waitFor();
		return tab;
	}

	it("keeps the words for one page while another page is saved or suggested", async () => {
		const kept = state.items;
		state.items = [...kept];
		const quill = await openPage(`${site("quill")}/`);
		const quillId = await newestTabId();
		const loom = await openPage(`${site("loom")}/`);
		const loomId = await newestTabId();

		const first = await popup(quillId);
		await typeAndClose(first, noteOf(first), "Ask about the price");
		const firstSuggest = await openSuggest(quillId);
		await typeAndClose(firstSuggest, reasonOf(firstSuggest), "Good for long letters.");

		const secondSuggest = await openSuggest(loomId);
		await reasonOf(secondSuggest).fill("Records the screen.");
		await secondSuggest.getByRole("button", { name: "Send suggestion" }).click();
		await secondSuggest.getByText("Thanks. Your suggestion is in.").waitFor();
		await secondSuggest.close();
		const second = await popup(loomId);
		await noteOf(second).fill("For the team");
		await second.locator("button.sv-save").click();
		await second.getByText("Added to Saved").waitFor();
		await second.close();
		assert.equal(saves().at(-1).body.note, "For the team");

		const again = await popup(quillId);
		await noteOf(again).waitFor();
		await again.waitForFunction(
			() => document.querySelector('[placeholder="Add a note, only you see it"]')?.value === "Ask about the price"
		);
		await shoot(again, "popup-words-kept");
		await again.close();
		const againSuggest = await openSuggest(quillId);
		await againSuggest.waitForTimeout(300);
		assert.equal(await reasonOf(againSuggest).inputValue(), "Good for long letters.");
		await againSuggest.close();
		state.items = kept;
		await loom.close();
		await quill.close();
	});

	it("saves the page a site went to without a page load, not its first page", async () => {
		const kept = state.items;
		state.items = [...kept];
		const clip = await openPage(`${site("reel")}/watch?v=1`);
		const clipId = await newestTabId();
		const one = await saveFromPopup(clipId);
		assert.deepEqual(
			{ url: one.url, canonicalUrl: one.canonicalUrl, title: one.title, description: one.description },
			{
				url: `${site("reel")}/watch?v=1`,
				canonicalUrl: `${site("reel")}/watch?v=1`,
				title: "First clip",
				description: "Words about the first clip.",
			}
		);
		assert.equal(one.cover, `${site("reel")}/pictures/first.svg`);

		await clip.getByRole("link", { name: "Next clip" }).click();
		await clip.getByRole("heading", { name: "Second clip" }).waitFor();
		const two = await saveFromPopup(clipId);
		assert.deepEqual(
			{ url: two.url, canonicalUrl: two.canonicalUrl, title: two.title, description: two.description, cover: two.cover },
			{ url: `${site("reel")}/watch?v=2`, canonicalUrl: null, title: "Second clip - Reel", description: "", cover: null }
		);
		state.items = kept;
		await clip.close();
	});

	it("says that an address is too long, and offers no Retry that cannot help", async () => {
		const before = saves().length;
		const address = longAddress("/");
		const parcel = await openPage(address);
		const parcelId = await newestTabId();
		const tab = await popup(parcelId);
		await tab.locator("button.sv-save").click();
		await tab.getByText(TOO_LONG).waitFor();
		assert.equal(await tab.getByRole("button", { name: /retry|try again/i }).count(), 0);
		await shoot(tab, "popup-too-long");
		await tab.close();

		const toast = parcel.locator("#un-save-toast-host .toast");
		const pageTab = { id: parcelId, url: address, title: "Parcel" };
		const ways = {
			"the menu on the page": () =>
				worker().evaluate((one) => chrome.contextMenus.onClicked.dispatch({ menuItemId: "un-save-page", pageUrl: one.url }, one), pageTab),
			"the menu on a link": () =>
				worker().evaluate(
					([one, linkUrl]) => chrome.contextMenus.onClicked.dispatch({ menuItemId: "un-save-link", pageUrl: one.url, linkUrl }, one),
					[pageTab, longAddress("/track")]
				),
			"the shortcut": () => worker().evaluate((one) => chrome.commands.onCommand.dispatch("save-page", one), pageTab),
		};
		for (const [way, save] of Object.entries(ways)) {
			await save();
			await toast.and(parcel.locator('[data-phase="error"]')).waitFor();
			assert.match(await toast.innerText(), /Could not save/, way);
			assert.ok((await toast.innerText()).includes(TOO_LONG), way);
			assert.equal(await toast.getByRole("button", { name: "Retry" }).count(), 0, way);
			if (way === "the shortcut") await shoot(parcel, "toast-too-long");
			await toast.getByRole("button", { name: "Close" }).click();
			await toast.waitFor({ state: "detached" });
		}
		assert.equal(saves().length, before, "an address that is too long is never sent");
		await parcel.close();
	});

	it("takes the hint at a link away when the page takes the link away", async () => {
		const options = await openPage(`chrome-extension://${extensionId()}/options.html`);
		const marks = options.getByRole("switch", { name: "Mark links to listed tools" });
		const turn = async (on) => {
			await marks.click();
			await options.waitForFunction((want) => document.querySelector("#opt-links")?.getAttribute("aria-checked") === want, String(on));
		};
		await turn(true);
		const asked = state.requests.length;
		const links = await openPage(`${site("garden")}/`);
		const hint = links.getByText("On Update Night", { exact: true });
		await links.locator("#rest a[data-un-tooltip]").waitFor();
		await until(() => state.requests.slice(asked).some((r) => r.path === "/api/entries/lookup"), "the links are looked up");

		await links.locator("#click a").hover();
		await hint.waitFor();
		await shoot(links, "link-hint");
		await links.locator("#click a").click();
		await links.getByText("The next page").waitFor();
		await hint.waitFor({ state: "detached" });

		await links.locator("#rest a").hover();
		await hint.waitFor();
		await links.getByText("Gone", { exact: true }).waitFor();
		await links.mouse.move(20, 500);
		await hint.waitFor({ state: "detached" });
		await links.close();
		await turn(false);
		await options.close();
	});
}
