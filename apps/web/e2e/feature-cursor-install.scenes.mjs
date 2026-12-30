// "Install Cursor CLI" gave the command of Grok Build (#352). Both agents, in
// every place that shows an install command: the window of the list, the
// agent's page and its sheet. What each shows, what Copy copies, and what a
// visitor on Windows is told. The Cursor tab of the setup window is here too,
// as the other place that has something to copy for Cursor.

import { mongoJson, WEB } from "./real-site.stack.mjs";

const LIST = "/directory?type=agents";
const NO_WINDOWS = "There is no Windows command here.";
const EDITOR = "A button opens your editor";
/** What the entry itself stores, which no install button may show. */
const STORED = "echo text-stored-on-the-entry";
const WINDOWS =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";

/** Label and command of every way, in the order they show. */
const WAYS = {
	"cursor-cli": [
		["macOS and Linux", "curl -fsSL https://cursor.com/install | bash"],
	],
	"grok-build": [
		[
			"macOS and Linux",
			"curl -fsSL https://x.ai/cli/unified/install.sh | bash",
		],
		["Windows PowerShell", "irm https://x.ai/cli/unified/install.ps1 | iex"],
	],
};

/** Both agents, unless another feature added one; returns their names. */
export function prepare() {
	return mongoJson(`
		const day = new Date(Date.now() - 45 * 86400000);
		const names = {};
		for (const [slug, name] of [["cursor-cli", "Pier CLI"], ["grok-build", "Breakwater Build"]]) {
			db.entries.updateOne({ slug }, {
				$set: { installSnippet: ${JSON.stringify(STORED)} },
				$setOnInsert: {
					kind: "tool", name,
					tagline: "Reads long logs and says what went wrong",
					description: "A made-up entry of the test site. It reads long logs and says what went wrong.",
					homepageUrl: "https://example.com/" + slug,
					categories: ["AI Agents"], tags: ["agents"], pricing: "free",
					body: { overview: "It reads the logs.", keyFeatures: ["Fast", "Small"] },
					status: "published", source: { kind: "manual" }, viewCount: 0,
					publishedAt: day, sharedAt: day, createdAt: day, updatedAt: day,
				},
			}, { upsert: true });
			names[slug] = db.entries.findOne({ slug }).name;
		}
		JSON.stringify(names);
	`);
}

function same(what, found, wanted) {
	const [is, should] = [found, wanted].map((one) => JSON.stringify(one));
	if (is !== should) {
		throw new Error(`${what} is ${is}, not ${should}`);
	}
}

/** Keeps what the page puts on the clipboard; call it before the first visit. */
async function watchCopies({ context, page }) {
	const engine = context.browser().browserType().name();
	if (engine === "chromium") {
		await context.grantPermissions(["clipboard-read", "clipboard-write"], {
			origin: WEB,
		});
	}
	await page.addInitScript(() => {
		window.copies = [];
		// Only a safe address has a clipboard.
		if (!window.Clipboard) {
			return;
		}
		const write = window.Clipboard.prototype.writeText;
		window.Clipboard.prototype.writeText = async function (text) {
			const copy = { text, worked: false };
			window.copies.push(copy);
			await write.call(this, text);
			copy.worked = true;
		};
	});
	return engine;
}

/** Presses the copy button of one block and compares it with its text. */
async function copies(page, block, engine) {
	const shown = await block.locator("pre").textContent();
	await block.getByRole("button").click();
	await block.getByRole("button", { name: "Copied" }).waitFor();
	const copy = await page.evaluate(() => window.copies.at(-1));
	same("the copied text", copy?.text, shown);
	if (engine === "chromium") {
		same("the copy worked", copy.worked, true);
	}
}

/** Every way that `box` shows is the agent's own, in full, and copies right. */
async function check({ box, engine, page, name, slug }) {
	const ways = WAYS[slug];
	const blocks = box.locator("div:has(> pre)");
	await blocks.first().waitFor();
	same(
		`the commands of ${slug}`,
		await box.locator("pre").allTextContents(),
		ways.map(([, command]) => command)
	);
	same(
		`the labels of ${slug}`,
		await box.getByRole("heading", { level: 3 }).allTextContents(),
		ways.map(([label]) => label)
	);
	for (const [at, [label]] of ways.entries()) {
		const block = blocks.nth(at);
		await block
			.getByRole("button", { name: `Copy the ${label} command for ${name}` })
			.waitFor();
		await copies(page, block, engine);
	}
	// Neither agent has a button for an editor.
	same(`${slug} names an editor`, await box.getByText(EDITOR).count(), 0);
	same(
		`${slug} says it has no Windows command`,
		await box.getByText(NO_WINDOWS).count(),
		slug === "cursor-cli" ? 1 : 0
	);
	// A command may not run out of the box, nor into the box's own margin.
	const over = await box.evaluate((node) => {
		const right = (one) => one.getBoundingClientRect().right;
		return Math.max(
			node.scrollWidth - node.clientWidth,
			...[...node.querySelectorAll("div:has(> pre)")].map(
				(block) => right(block) - right(block.parentElement)
			)
		);
	});
	if (over > 1) {
		throw new Error(
			`a command of ${slug} is ${Math.round(over)}px too wide for its box`
		);
	}
}

/** Opens the install window of an agent in the list. */
async function openWindow(page, name) {
	await page
		.getByRole("button", { exact: true, name: `Install ${name}` })
		.click();
	const box = page.getByRole("dialog");
	await box.getByRole("heading", { name: `Install ${name}` }).waitFor();
	return box;
}

async function closeWindow(page) {
	await page.keyboard.press("Escape");
	await page.getByRole("dialog").waitFor({ state: "hidden" });
}

const installOf = (page) => page.getByRole("region", { name: "Install" });

async function noStoredText(page, where) {
	const text = await page.locator("body").innerText();
	if (text.includes(STORED)) {
		throw new Error(`${where} shows the text stored on the entry`);
	}
}

export const scenes = [
	{
		name: "window",
		play: async ({ context, open, page, shot, site }) => {
			const engine = await watchCopies({ context, page });
			await open(LIST);
			for (const slug of Object.keys(WAYS)) {
				const name = site["cursor-install"][slug];
				const box = await openWindow(page, name);
				await shot(`1-window-${slug}`);
				await check({ box, engine, name, page, slug });
				await closeWindow(page);
			}
		},
	},
	{
		name: "page",
		play: async ({ context, open, page, shot, site }) => {
			const engine = await watchCopies({ context, page });
			for (const slug of Object.keys(WAYS)) {
				const name = site["cursor-install"][slug];
				await open(`/agents/${slug}`);
				await check({ box: installOf(page), engine, name, page, slug });
				await noStoredText(page, `the page of ${slug}`);
				await shot(`2-page-${slug}`);
			}
		},
	},
	{
		name: "sheet",
		play: async ({ context, open, page, shot, site }) => {
			const engine = await watchCopies({ context, page });
			const slug = "cursor-cli";
			const name = site["cursor-install"][slug];
			await open(LIST);
			await page.locator(`main a[href$="/agents/${slug}"]`).first().click();
			const sheet = page.getByRole("dialog", { exact: true, name });
			await sheet.waitFor();
			await check({ box: installOf(sheet), engine, name, page, slug });
			await noStoredText(page, "the sheet");
			await shot("3-sheet");
			// The sheet has an address of its own, which opens the whole page.
			await page.reload({ waitUntil: "load" });
			await page.getByRole("heading", { level: 1, name }).waitFor();
			same("sheets after a reload", await sheet.count(), 0);
			await check({ box: installOf(page), engine, name, page, slug });
			await shot("4-reloaded");
		},
	},
	{
		context: { userAgent: WINDOWS },
		name: "windows",
		play: async ({ open, page, shot, site }) => {
			const names = site["cursor-install"];
			await open(LIST);
			const cursor = await openWindow(page, names["cursor-cli"]);
			await cursor.getByText(NO_WINDOWS).waitFor();
			same("Windows ways", await cursor.getByText("PowerShell").count(), 0);
			await shot("5-windows-cursor");
			await closeWindow(page);
			const grok = await openWindow(page, names["grok-build"]);
			await grok.getByText("Windows PowerShell").waitFor();
			same("the hint", await grok.getByText(NO_WINDOWS).count(), 0);
			await shot("6-windows-grok");
			await closeWindow(page);
			// The hint sends them to the agent's website, which its page links to.
			await open("/agents/cursor-cli");
			await installOf(page).getByText(NO_WINDOWS).waitFor();
			const visit = page
				.getByRole("link", { name: "Visit site" })
				.filter({ visible: true })
				.first();
			const to = new URL(await visit.getAttribute("href"));
			same(
				"Visit site",
				to.origin + to.pathname,
				"https://example.com/cursor-cli"
			);
			await shot("7-windows-page");
		},
	},
	{
		name: "setup",
		play: async ({ context, open, page, shot }) => {
			const engine = await watchCopies({ context, page });
			await open("/");
			await page
				.getByRole("button", { name: "Onboard your agent" })
				.filter({ visible: true })
				.first()
				.click();
			const box = page.getByRole("dialog");
			await box.getByRole("tab", { name: "Cursor" }).click();
			const tab = box.getByRole("tabpanel", { name: "Cursor" });
			const block = tab.locator("div:has(> pre)");
			// Update Night's address in Cursor's own format, not an installer.
			const setup = JSON.parse(await block.locator("pre").textContent());
			same("the setup for Cursor", setup, {
				mcpServers: { updatenight: { url: "http://localhost:3000/mcp" } },
			});
			const link = tab.getByRole("link", { name: "Add to Cursor" });
			const to = new URL(await link.getAttribute("href"));
			same("the editor that opens", to.protocol, "cursor:");
			same(
				"the setup in the link",
				JSON.parse(atob(to.searchParams.get("config"))),
				setup.mcpServers.updatenight
			);
			await copies(page, block, engine);
			await tab.scrollIntoViewIfNeeded();
			await shot("8-setup-cursor");
		},
	},
];
