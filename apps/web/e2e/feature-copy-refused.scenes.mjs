// Copy buttons said "Copied" when the browser refused the copy (#366). Now a
// message says that it did not work and holds the text, which one press
// selects. Played on an install command, a command in a window, a share link,
// the badge and card code, a brand colour, an invite link and the secret of a
// webhook. The last scene is a copy that works.

import { HOOKS } from "./feature-webhooks.outside.mjs";
import { watchCopies } from "./page-clipboard.mjs";

// The two agents with an install command, and webhooks switched on.
export { prepare } from "./feature-cursor-install.scenes.mjs";
export { switches } from "./feature-webhooks.scenes.mjs";

const AGENT = "/agents/cursor-cli";
const TOOL = "/tools/harbour-tool-1";
const REFUSED = "Could not copy. Select this text and copy it yourself.";
const COPIED = /copied/i;
const COPY_COMMAND = /^Copy the .+ command for /;
const COPY_INK = /^Copy Ink, /;
const SPACES = /\s+/g;

const plain = (text) => text.replace(SPACES, " ").trim();
const message = (page) =>
	page.locator("[data-sonner-toast]").filter({ hasText: REFUSED });

/** Says what differs without the text itself: it can be a secret. */
function sameText(what, found, wanted) {
	if (!wanted || plain(found) !== plain(wanted)) {
		throw new Error(
			`${what} is not the text of the page (${found.length} and ${wanted?.length} signs)`
		);
	}
}

/**
 * Presses `button`, which must not say that it copied, and selects the text in
 * the message with one press. Returns that text.
 */
async function refusedCopy({ button, name, page, shot, text }) {
	await button.scrollIntoViewIfNeeded();
	// A locator by name loses a button that changes its name.
	const held = await button.elementHandle();
	await held.click();
	await message(page).waitFor();
	const says = await held.evaluate(
		(node) => `${node.getAttribute("aria-label") ?? ""} ${node.textContent}`
	);
	if (COPIED.test(says)) {
		throw new Error(`${name}: the button says "${plain(says)}"`);
	}
	const words = message(page).locator("[data-description] > span");
	const kept = await words.textContent();
	if (text) {
		sameText(`${name}: the message`, kept, text);
	}
	await words.click();
	const chosen = await page.evaluate(() => String(window.getSelection()));
	sameText(`${name}: what one press selects`, chosen, kept);
	await shot(name);
	return kept;
}

/** The install command of the agent's page and its copy button. */
async function command(page) {
	const block = page
		.getByRole("region", { name: "Install" })
		.locator("div:has(> pre)")
		.first();
	return {
		button: block.getByRole("button"),
		text: await block.locator("pre").textContent(),
	};
}

export const scenes = [
	{
		name: "install",
		play: async ({ context, open, page, shot }) => {
			await watchCopies({ context, page, refused: true });
			await open(AGENT);
			const { button, text } = await command(page);
			await refusedCopy({ button, name: "1-install", page, shot, text });
		},
	},
	{
		name: "window",
		play: async ({ context, open, page, shot }) => {
			await watchCopies({ context, page, refused: true });
			await open("/");
			await page
				.getByRole("button", { name: "Onboard your agent" })
				.filter({ visible: true })
				.first()
				.click();
			const box = page.getByRole("dialog");
			await box.getByRole("tab", { name: "Cursor" }).click();
			const block = box
				.getByRole("tabpanel", { name: "Cursor" })
				.locator("div:has(> pre)");
			await refusedCopy({
				button: block.getByRole("button"),
				name: "2-window",
				page,
				shot,
				text: await block.locator("pre").textContent(),
			});
			// Selecting the text in the message leaves the window open.
			if (!(await block.isVisible())) {
				throw new Error("the window closed");
			}
		},
	},
	{
		name: "share",
		play: async ({ context, open, page, shot, view }) => {
			await watchCopies({ context, page, refused: true });
			await open(TOOL);
			// On a phone the button is a row of the drawer behind "…".
			if (view.width < 640) {
				await page
					.getByRole("button", { exact: true, name: "More actions" })
					.filter({ visible: true })
					.first()
					.click();
				await page
					.locator("[data-slot=drop-drawer-item]", { hasText: "Share" })
					.first()
					.click();
			} else {
				await page
					.locator("details.un-share > summary")
					.filter({ visible: true })
					.first()
					.click();
			}
			const link = await refusedCopy({
				button: page
					.getByRole("button", { exact: true, name: "Copy link" })
					.filter({ visible: true })
					.first(),
				name: "3-share",
				page,
				shot,
			});
			// The whole address, which the menu itself shortens.
			if (new URL(link).pathname !== TOOL) {
				throw new Error(`the message holds ${link}`);
			}
		},
	},
	{
		name: "code",
		play: async ({ context, open, page, shot }) => {
			await watchCopies({ context, page, refused: true });
			for (const [name, title] of [
				["4-badge", "Add a badge to your site"],
				["5-card", "Embed a card"],
			]) {
				await open(TOOL);
				await page.getByText("Is this yours?").click();
				const panel = page
					.locator("section")
					.filter({ has: page.getByRole("heading", { name: title }) })
					.last();
				await refusedCopy({
					button: panel.getByRole("button", { exact: true, name: "Copy" }),
					name,
					page,
					shot,
					text: await panel.locator("p.select-all").textContent(),
				});
			}
		},
	},
	{
		name: "colour",
		play: async ({ context, open, page, shot }) => {
			await watchCopies({ context, page, refused: true });
			await open("/brand");
			const button = page.getByRole("button", { name: COPY_INK });
			const label = await button.getAttribute("aria-label");
			await refusedCopy({
				button,
				name: "6-colour",
				page,
				shot,
				text: label.replace(COPY_INK, ""),
			});
		},
	},
	{
		as: "bo",
		name: "invite",
		play: async ({ context, open, page, shot }) => {
			await watchCopies({ context, page, refused: true });
			await open("/account/referrals");
			await refusedCopy({
				button: page.getByRole("button", { name: "Copy your link" }),
				name: "7-invite",
				page,
				shot,
				text: await page.getByLabel("Your invite link").inputValue(),
			});
		},
	},
	{
		as: "bo",
		name: "secret",
		play: async ({ context, open, page, shot, view }) => {
			await watchCopies({ context, page, refused: true });
			const url = `https://${HOOKS}/copy-${view.name}`;
			await open("/account#account-webhooks");
			await page.getByRole("button", { name: "Add webhook" }).click();
			const sheet = page.getByRole("dialog");
			await sheet.getByLabel("Address").fill(url);
			await sheet.getByRole("button", { name: "Add webhook" }).click();
			const box = page
				.getByRole("status")
				.filter({ hasText: "Save your signing secret" });
			await box.waitFor();
			await sheet.waitFor({ state: "hidden" });
			await refusedCopy({
				button: box.getByRole("button", { exact: true, name: "Copy" }),
				name: "8-secret",
				page,
				shot,
				text: await box.locator("code").textContent(),
			});
			// It is shown this once, so it stays until they say they have it.
			await box.getByRole("button", { name: "I saved it" }).click();
			await box.waitFor({ state: "hidden" });
			const row = page.getByRole("listitem").filter({ hasText: url });
			await row.getByRole("button", { name: "Remove" }).click();
			await page
				.getByRole("alertdialog")
				.or(page.getByRole("dialog"))
				.getByRole("button", { name: "Remove" })
				.click();
			await row.waitFor({ state: "hidden" });
		},
	},
	{
		name: "works",
		play: async ({ context, open, page, shot }) => {
			const engine = await watchCopies({ context, page, refused: true });
			await open(AGENT);
			const { button, text } = await command(page);
			await button.click();
			await message(page).waitFor();
			// The person gives the right and tries again: the message goes.
			await page.evaluate(() => {
				window.copyRefused = false;
			});
			await button.click();
			await page
				.getByRole("button", { exact: true, name: "Copied" })
				.first()
				.waitFor();
			await message(page).waitFor({ state: "detached" });
			await shot("9-works");
			const copy = await page.evaluate(() => window.copies.at(-1));
			sameText("what was copied", copy.text, text);
			if (engine === "chromium" && !copy.worked) {
				throw new Error("the browser did not take the copy");
			}
			await page.getByRole("button", { name: COPY_COMMAND }).first().waitFor();
		},
	},
];
