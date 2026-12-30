// The security incidents page (#125), its filters, and the line about known
// problems on the page of a tool, an agent and a component library.

import { mongoJson } from "./real-site.stack.mjs";

/** Adds made-up advisories and returns the library that one of them names. */
export function prepare() {
	return mongoJson(`
		const component = db.entries.findOne({
			status: "published", componentLibrarySlug: { $exists: true, $ne: null },
		});
		const library = component.componentLibrarySlug;
		const tool = { kind: "tool", slug: "harbour-tool-1", name: "Harbour tool 1" };
		const rows = [
			{
				title: "A long log line runs as a command in harbour-log-reader",
				severity: "critical", score: 9.8, exploited: true, entries: [tool],
				packages: [{ ecosystem: "npm", name: "harbour-log-reader", affected: "< 2.4.1", fixed: "2.4.1" }],
			},
			{
				title: "Anyone on the same network can read saved logs",
				severity: "high", score: 7.5, entries: [tool, { kind: "tool", slug: "aider", name: "Harbour agent" }],
				packages: [
					{ ecosystem: "npm", name: "@harbour-tools/a-package-with-a-really-long-name-that-does-not-wrap", affected: ">= 1.0.0, < 1.9.3", fixed: "1.9.3" },
					{ ecosystem: "pip", name: "harbour-logs", affected: "<= 0.8.2", fixed: "" },
				],
			},
			{
				title: "A crafted theme can run script in a component library",
				severity: "medium", score: 5.4, entries: [{ kind: "component-library", slug: library, name: library }],
				packages: [{ ecosystem: "npm", name: "harbour-ui", affected: "< 3.0.0", fixed: "3.0.0" }],
			},
			...Array.from({ length: 21 }, (_, nr) => ({
				title: "Made-up problem " + (nr + 1) + " in a package that nobody lists",
				severity: ["low", "unknown", "medium"][nr % 3], score: nr % 3 === 1 ? null : 3.1, entries: [],
				packages: [{ ecosystem: ["go", "rust", "maven"][nr % 3], name: "made-up/package-" + nr, affected: "< 1.0." + nr, fixed: "1.0." + nr }],
			})),
		].map((row, nr) => {
			const day = new Date(Date.now() - nr * 86400000);
			return {
				exploited: false,
				...row,
				cveId: nr % 4 === 3 ? null : "CVE-2099-" + (10000 + nr),
				createdAt: day,
				ecosystems: [...new Set(row.packages.map((one) => one.ecosystem))],
				ghsaId: "GHSA-made-upaa-" + String(1000 + nr),
				matchUrls: [], matchedAt: day, publishedAt: day,
				references: ["https://example.com/advisory/" + nr],
				sourceRepo: "https://github.com/example/made-up",
				summary: "A made-up advisory of the test site. It says what goes wrong, who is affected and what to do about it. ".repeat(3).trim(),
				updatedAt: day, withdrawnAt: null,
			};
		});
		db.securityadvisories.insertMany(rows);
		JSON.stringify({ library });
	`);
}

const line = (page) => page.getByTestId("entry-security");

/** A row of an open menu: a menu item, on a phone a button in the drawer. */
const row = (page, name) =>
	page
		.getByRole("menuitem", { name })
		.or(page.getByRole("dialog").getByRole("button", { name }))
		.or(page.getByRole("dialog").getByRole("link", { name }));

export const scenes = [
	{
		name: "list",
		play: async ({ open, page, shot }) => {
			await open("/security");
			await page.getByText("A long log line runs as a command").waitFor();
			await shot("1-list");
			await shot("2-whole-list", { fullPage: true });
			await page.getByRole("button", { name: "severity" }).click();
			await shot("3-severity-menu");
			await row(page, "critical").click();
			await page.waitForURL((url) => url.href.includes("severity=critical"));
			await page
				.getByText("Anyone on the same network")
				.waitFor({ state: "hidden" });
			await shot("4-critical");
			await open("/security?q=nothing-has-this-name");
			await shot("5-nothing-found");
		},
	},
	{
		name: "entry-line",
		play: async ({ open, page, shot, site }) => {
			await open("/tools/harbour-tool-1");
			await line(page).getByText("2 known security problems").waitFor();
			await line(page).scrollIntoViewIfNeeded();
			await shot("6-tool-page");
			await line(page).click();
			await page.waitForURL((url) => url.href.includes("/security?entry="));
			await page.getByText("Anyone on the same network").waitFor();
			if (await page.getByText("Made-up problem 1 ").count()) {
				throw new Error("the list is not only about this tool");
			}
			await shot("7-only-this-tool");
			await page.getByRole("link", { name: "Remove this filter" }).click();
			await page.getByText("Made-up problem 1 ").first().waitFor();
			await open("/agents/aider");
			await line(page).getByText("1 known security problem").waitFor();
			await line(page).scrollIntoViewIfNeeded();
			await shot("8-agent-page");
			await open(`/libraries/${site.security.library}`);
			await line(page).getByText("1 known security problem").waitFor();
			await line(page).scrollIntoViewIfNeeded();
			await shot("9-library-page");
			await open("/tools/harbour-tool-2");
			if (await line(page).count()) {
				throw new Error("a tool without known problems has the line");
			}
		},
	},
];
