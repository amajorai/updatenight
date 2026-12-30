// The agents of the directory with their install buttons (#122), and the card
// of the home page for the MCP server, the skill and the CLI (#123).

import { AGENTS, addAgents, LONG_NAME } from "./feature-extra.data.mjs";
import { watchCopies } from "./page-clipboard.mjs";

const LIST = "/directory?type=agents";
const CARD = "Update Night in your agent and terminal";
const CLOSE_CARD = "Hide this and do not show again";
const SETUP = "Onboard your agent";

export function prepare() {
	addAgents();
}

/** Fails when something in the open window is cut off at the side. */
async function fits(box, what) {
	const over = await box.evaluate(
		(node) => node.scrollWidth - node.clientWidth
	);
	if (over > 1) {
		throw new Error(`${what} is ${over}px too wide`);
	}
}

/** Fails when the last copy is not the text of one of the commands. */
async function copiedOne(page, ways) {
	const text = await page.evaluate(() => window.copies.at(-1)?.text ?? "");
	if (!(text && ways.includes(text.trim()))) {
		throw new Error(`the page copied "${text}"`);
	}
}

export const scenes = [
	{
		name: "install",
		play: async ({ context, open, page, shot }) => {
			await watchCopies({ context, page });
			await open(LIST);
			await page
				.getByRole("button", { name: `Install ${LONG_NAME}` })
				.waitFor();
			await shot("1-agents", { fullPage: true });
			const seen = new Map();
			for (const [slug, name] of AGENTS) {
				await page
					.getByRole("button", { exact: true, name: `Install ${name}` })
					.click();
				const box = page.getByRole("dialog");
				await box.getByRole("heading", { name: `Install ${name}` }).waitFor();
				await fits(box, `the window of ${slug}`);
				await shot(`2-install-${slug}`);
				const ways = await box
					.locator("pre, code")
					.evaluateAll((all) => all.map((one) => one.textContent.trim()));
				for (const text of new Set(ways)) {
					if (seen.has(text) && seen.get(text) !== slug) {
						throw new Error(`${slug} and ${seen.get(text)} share "${text}"`);
					}
					seen.set(text, slug);
				}
				console.log(`install ${slug}: ${[...new Set(ways)].join(" ; ")}`);
				const copy = box.getByRole("button", { name: "Copy the" }).first();
				if (await copy.count()) {
					await copy.click();
					await box.getByRole("button", { name: "Copied" }).first().waitFor();
					await copiedOne(page, ways);
				}
				await page.keyboard.press("Escape");
				await box.waitFor({ state: "hidden" });
			}
		},
	},
	{
		name: "agent-page",
		play: async ({ context, open, page, shot }) => {
			await watchCopies({ context, page });
			await open("/agents/goose-grgqhy");
			const install = page.getByRole("region", { name: "Install" });
			await install.waitFor();
			await shot("3-page", { fullPage: true });
			await install.getByRole("button", { name: "Copy the" }).first().click();
			await install.getByRole("button", { name: "Copied" }).first().waitFor();
			await copiedOne(
				page,
				await install
					.locator("pre, code")
					.evaluateAll((all) => all.map((one) => one.textContent.trim()))
			);
			await shot("4-copied");
			await page
				.getByRole("navigation", { name: "Breadcrumb" })
				.getByRole("link", { name: "Agents" })
				.click();
			await page.waitForURL((url) => url.search.includes("type=agents"));
			await page.getByRole("button", { name: "Install Cove" }).waitFor();
			await page.locator('main a[href$="/goose-grgqhy"]').first().click();
			await page.getByRole("heading", { level: 1, name: LONG_NAME }).waitFor();
			await shot("5-from-list");
			await page.goBack();
			await page.getByRole("button", { name: "Install Cove" }).waitFor();
			await shot("6-back");
		},
	},
	{
		name: "home-card",
		play: async ({ context, open, page, shot }) => {
			await open("/");
			const card = page.getByRole("heading", { name: CARD });
			await card.waitFor();
			// The boxes of the loading page have to be gone, or the card moves.
			await page.waitForLoadState("load");
			await page.waitForTimeout(800);
			await card.scrollIntoViewIfNeeded();
			await shot("7-card-with-banner");
			const setup = page.getByRole("button", { name: SETUP });
			const banner = page.locator("[data-welcome-banner]");
			if (await banner.isVisible()) {
				await banner
					.getByRole("button", { name: "Close and do not show again" })
					.click();
				await banner.waitFor({ state: "hidden" });
			}
			await card.scrollIntoViewIfNeeded();
			if ((await setup.filter({ visible: true }).count()) !== 1) {
				throw new Error("the setup button does not show exactly once");
			}
			await shot("8-card");
			await setup.filter({ visible: true }).click();
			const box = page.getByRole("dialog");
			await box.getByRole("heading", { name: SETUP }).waitFor();
			await fits(box, "the setup window");
			await shot("9-setup");
			await page.keyboard.press("Escape");
			await box.waitFor({ state: "hidden" });
			for (const to of ["mcp", "skill", "cli"]) {
				await open("/");
				const before = context.pages().length;
				await page
					.locator(`main a[href$="/docs/${to}"]`)
					.filter({ visible: true })
					.first()
					.click();
				await page.waitForURL((url) => url.pathname === `/docs/${to}`);
				if (context.pages().length !== before) {
					throw new Error(`${to} opens a new tab`);
				}
				await shot(`10-docs-${to}`);
			}
			await open("/");
			await page.getByRole("button", { name: CLOSE_CARD }).click();
			await card.waitFor({ state: "hidden" });
			await shot("11-card-closed");
			await open("/");
			await page.waitForTimeout(700);
			if (await card.count()) {
				throw new Error("the closed card came back");
			}
		},
	},
];
