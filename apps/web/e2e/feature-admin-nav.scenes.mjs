// The admin's tab bar on phones (#168), with a real admin on the real site:
// four tabs and More, every section behind them, and Back.
// admin-phone-nav.browser.mjs checks the bar itself against made-up answers.

const onPhone = (page) => page.viewportSize().width < 500;
const drawerOf = (page) =>
	page.getByRole("navigation", { name: "More admin sections" });
const at = (page, path) =>
	page.waitForURL((url) => url.pathname.replace(/\/$/, "") === path);

function must(condition, words) {
	if (!condition) {
		throw new Error(words);
	}
}

/** The bar, whole on the screen and with the right item lit. */
async function checkBar(page, name) {
	const bar = page.getByRole("navigation", { name: "Admin sections" });
	await bar.waitFor();
	const box = await bar.boundingBox();
	const { height, width } = page.viewportSize();
	must(
		box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height,
		`the bar is off the screen: ${JSON.stringify(box)}`
	);
	const link = bar.getByRole("link", { exact: true, name });
	const lit = (await link.count())
		? (await link.getAttribute("aria-current")) === "page"
		: (await bar
				.getByRole("button", { exact: true, name: "More" })
				.getAttribute("data-active")) === "true";
	must(lit, `${name} is open and not lit in the bar`);
	return bar;
}

export const scenes = [
	{
		as: "root",
		name: "bar",
		play: async ({ open, page, shot }) => {
			await open("/admin");
			if (!onPhone(page)) {
				await page
					.getByRole("navigation", { exact: true, name: "Admin" })
					.waitFor();
				await shot("wide-overview");
				return;
			}
			const bar = await checkBar(page, "Overview");
			await shot("1-overview");
			for (const name of ["Entries", "News", "Publishers"]) {
				const tab = bar.getByRole("link", { exact: true, name });
				const address = await tab.getAttribute("href");
				await tab.tap();
				await at(page, address);
				await checkBar(page, name);
				await shot(`2-${name.toLowerCase()}`);
			}
			await page.goBack();
			await checkBar(page, "News");
		},
	},
	{
		as: "root",
		name: "more",
		play: async ({ open, page, shot }) => {
			if (!onPhone(page)) {
				return;
			}
			await open("/admin/entries");
			const more = page
				.getByRole("navigation", { name: "Admin sections" })
				.getByRole("button", { exact: true, name: "More" });
			const drawer = drawerOf(page);
			await more.tap();
			await drawer.waitFor();
			await shot("3-more");
			// Back closes the drawer and stays on the page.
			await page.goBack();
			await drawer.waitFor({ state: "hidden" });
			await at(page, "/admin/entries");
			await more.tap();
			await drawer.waitFor();
			const all = await drawer.getByRole("link").evaluateAll((found) =>
				found.map((link) => ({
					href: new URL(link.href).pathname,
					name: link.textContent.trim(),
				}))
			);
			// The last one goes back to the site itself.
			const links = all.filter(({ href }) => href.startsWith("/admin"));
			must(all.at(-1).href === "/", "no way back to the site in More");
			must(links.length > 5, "More holds hardly any section");
			await drawer.getByRole("link").last().scrollIntoViewIfNeeded();
			await shot("4-more-end");
			for (const [nr, { href, name }] of links.entries()) {
				if (nr > 0) {
					await more.tap();
					await drawer.waitFor();
				}
				await drawer.getByRole("link", { exact: true, name }).tap();
				await at(page, href);
				await drawer.waitFor({ state: "hidden" });
				await checkBar(page, name);
				await shot(`5${href.replaceAll("/", "-")}`);
			}
			await page.goBack();
			await at(page, links.at(-2).href);
			await checkBar(page, links.at(-2).name);
			await more.tap();
			await drawer.getByRole("link").last().tap();
			await page.waitForURL((url) => url.pathname === "/");
		},
	},
	{
		as: "bo",
		name: "not-an-admin",
		play: async ({ open, page }) => {
			await open("/admin");
			must(
				(await page
					.getByRole("navigation", { name: "Admin sections" })
					.count()) === 0,
				"a member sees the admin bar"
			);
		},
	},
];
