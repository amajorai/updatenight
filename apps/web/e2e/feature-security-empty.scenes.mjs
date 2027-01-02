// While no advisory is stored, nothing leads to the security incidents page
// and search engines are told to leave it out. The link comes by itself with
// the first advisory (#125). Alone: it empties the list of feature-security.

import { mongo } from "./real-site.stack.mjs";

export const alone = true;

/** The web server keeps the answer for a minute. */
const KEPT_MS = 90_000;
/** What search engines are told comes from an answer of up to 5 minutes old. */
const ROBOTS_KEPT_MS = 330_000;

const link = (page) =>
	page.locator("footer").getByRole("link", { name: "Security incidents" });

/** Opens the page again until the footer has the link, or has it no more. */
async function footerUntil({ open, page }, there) {
	const end = Date.now() + KEPT_MS;
	for (;;) {
		await open("/deals");
		await page.locator("footer").waitFor();
		if ((await link(page).count()) > 0 === there) {
			return;
		}
		if (Date.now() > end) {
			throw new Error(`the footer ${there ? "has no" : "still has the"} link`);
		}
		await page.waitForTimeout(3000);
	}
}

/** Opens the empty page until search engines are told to leave it out. */
async function closedToSearch({ open, page }) {
	const end = Date.now() + ROBOTS_KEPT_MS;
	for (;;) {
		await open("/security");
		await page.getByText("Nothing here yet").waitFor();
		const robots = await page
			.locator('meta[name="robots"]')
			.first()
			.getAttribute("content");
		if (robots?.includes("noindex")) {
			return;
		}
		if (Date.now() > end) {
			throw new Error(`the empty page may be indexed: ${robots}`);
		}
		await page.waitForTimeout(10_000);
	}
}

export const scenes = [
	{
		name: "no-advisory",
		play: async (scene) => {
			const { page, shot } = scene;
			mongo("db.securityadvisories.deleteMany({})");
			await footerUntil(scene, false);
			await page.locator("footer").scrollIntoViewIfNeeded();
			await shot("1-footer-without-the-link");
			await closedToSearch(scene);
			await shot("2-the-empty-page");
		},
	},
	{
		name: "first-advisory",
		play: async (scene) => {
			const { page, shot, view } = scene;
			// Once is enough: each change takes the web server up to a minute.
			if (view.name !== "390-dark") {
				return;
			}
			mongo(`
				const day = new Date();
				db.securityadvisories.insertOne({
					createdAt: day, cveId: "CVE-2099-20000", ecosystems: ["npm"], entries: [],
					exploited: false, ghsaId: "GHSA-made-upaa-2000", matchUrls: [], matchedAt: day,
					packages: [{ ecosystem: "npm", name: "harbour-first", affected: "< 1.0.1", fixed: "1.0.1" }],
					publishedAt: day, references: [], score: 5, severity: "medium", sourceRepo: "",
					summary: "A made-up advisory of the test site.",
					title: "The first made-up problem", updatedAt: day, withdrawnAt: null,
				});
			`);
			await footerUntil(scene, true);
			await link(page).scrollIntoViewIfNeeded();
			await shot("3-footer-with-the-link");
			await link(page).click();
			await page.getByText("The first made-up problem").waitFor();
			await shot("4-the-first-advisory");
		},
	},
];
