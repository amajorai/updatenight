import { describe, expect, test } from "bun:test";
import { act } from "react";
import type { CatalogApi, Entry, NewsItem } from "./api.ts";
import type { CatalogAppProps } from "./tui.tsx";

type TestSetup = Awaited<
	ReturnType<typeof import("@opentui/react/test-utils").testRender>
>;

const entry: Entry = {
	kind: "tool",
	slug: "vector-search",
	name: "Vector Search",
	tagline: "Search vectors with a small API",
	pricing: "free",
	categories: ["Search"],
	homepageUrl: "https://vectors.example",
	installSnippet: "bun add vector-search",
	description: "A small example entry.",
	repoUrl: null,
	docsUrl: null,
	componentLibrarySlug: null,
	componentSlug: null,
};

const news: NewsItem = {
	title: "A new AI developer release",
	summary: "A summary for the news detail view.",
	sourceName: "Update Night",
	sourceUrl: "https://news.example/release",
	topics: ["LLMs", "MCP"],
	postedAt: "2026-09-25T10:00:00.000Z",
};

const api: CatalogApi = {
	getEntry: async () => entry,
	getEntryFiles: async () => ({
		files: [{ path: "src/button.tsx", content: "export {};" }],
	}),
	getNews: async () => ({ items: [news], total: 1, page: 1, limit: 30 }),
	listEntries: async () => ({
		items: [entry],
		total: 1,
		page: 1,
		limit: 20,
		pages: 1,
	}),
	semanticSearch: async () => ({
		items: [entry],
		total: 1,
		page: 1,
		limit: 20,
		pages: 1,
	}),
};

/** Waits `ms`, then draws the next frame with `draw`, inside act. */
async function settle(
	setup: TestSetup,
	ms: number,
	draw: "flush" | "renderOnce" = "flush",
): Promise<void> {
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, ms));
		await setup[draw]();
	});
}

/**
 * Renders the catalog app at 100 by 30 with no token, lets `start` draw the
 * first frame (a flush unless the test asks otherwise), runs `check` on the
 * test renderer and destroys the renderer afterwards.
 */
async function withCatalogApp(
	props: Pick<CatalogAppProps, "api"> & Partial<CatalogAppProps>,
	check: (setup: TestSetup) => Promise<void>,
	start: (setup: TestSetup) => Promise<void> = (setup) => setup.flush(),
): Promise<void> {
	const [{ testRender }, { CatalogApp }] = await Promise.all([
		import("@opentui/react/test-utils"),
		import("./tui.tsx"),
	]);
	let setup: TestSetup | undefined;
	await act(async () => {
		setup = await testRender(
			<CatalogApp token={null} onQuit={() => {}} {...props} />,
			{ width: 100, height: 30 },
		);
		await start(setup);
	});
	if (!setup) {
		throw new Error("TUI test renderer did not start.");
	}
	const currentSetup = setup;
	try {
		await check(currentSetup);
	} finally {
		await act(async () => {
			currentSetup.renderer.destroy();
		});
	}
}

describe("catalog TUI", () => {
	test("shows matching catalog entries after the user types a search", async () => {
		await withCatalogApp({ api }, async (setup) => {
			await act(async () => {
				setup.mockInput.pressKey("v");
				await setup.flush();
			});
			await settle(setup, 500);
			expect(setup.captureCharFrame()).toContain("Vector Search");
		});
	});

	test("draws catalog text without its terminal control characters", async () => {
		const hostileApi: CatalogApi = {
			...api,
			listEntries: async () => ({
				items: [
					{
						...entry,
						name: "Vector\u001b[31m Search\u0007",
						tagline: "Search\u009b2J vectors\r\nwith a small API",
						description: "First line\u001b[2J\nSecond line",
					},
				],
				total: 1,
				page: 1,
				limit: 20,
				pages: 1,
			}),
			getNews: async () => {
				throw new Error("offline\u001b]0;title\u0007 for now");
			},
		};
		await withCatalogApp({ api: hostileApi }, async (currentSetup) => {
			await settle(currentSetup, 0);
			const statusFrame = currentSetup.captureCharFrame();
			expect(statusFrame).toContain("News failed: offline]0;title for now");
			expect(statusFrame).not.toContain("\u001b");
			expect(statusFrame).not.toContain("\u0007");

			await act(async () => {
				currentSetup.mockInput.pressKey("v");
				await currentSetup.flush();
			});
			await settle(currentSetup, 500);
			const listFrame = currentSetup.captureCharFrame();
			expect(listFrame).toContain("Vector[31m Search");
			expect(listFrame).toContain("Search2J vectorswith a small API");

			await act(async () => {
				currentSetup.mockInput.pressEnter();
			});
			await settle(currentSetup, 0, "renderOnce");
			const detailFrame = currentSetup.captureCharFrame();
			expect(detailFrame).toContain("ENTRY DETAIL");
			expect(detailFrame).toContain("First line[2J");
			expect(detailFrame).toContain("Second line");
			for (const frame of [listFrame, detailFrame]) {
				expect(frame).not.toContain("\u001b");
				expect(frame).not.toContain("\u0007");
				expect(frame).not.toContain("\u009b");
				expect(frame).not.toContain("\r");
			}
		});
	});

	test("renders search, news, browse, and entry detail views", async () => {
		await withCatalogApp(
			{ api, onInstall: async () => "Installed one file in /project." },
			async (setup) => {
				const press = async (name: string): Promise<void> => {
					await act(async () => {
						if (name === "tab") {
							setup.mockInput.pressTab();
						} else if (name === "enter") {
							setup.mockInput.pressEnter();
						} else if (
							name === "up" ||
							name === "down" ||
							name === "left" ||
							name === "right"
						) {
							setup.mockInput.pressArrow(name);
						} else {
							setup.mockInput.pressKey(name);
						}
					});
					await settle(setup, 0, "renderOnce");
				};
				await settle(setup, 0, "renderOnce");
				expect(setup.captureCharFrame()).toContain("UPDATE NIGHT");
				expect(setup.captureCharFrame()).toContain("Search");

				await press("tab");
				expect(setup.captureCharFrame()).toContain("AI News");
				expect(setup.captureCharFrame()).toContain(
					"A new AI developer release",
				);

				await press("tab");
				expect(setup.captureCharFrame()).toContain("Kind: Tools");
				expect(setup.captureCharFrame()).toContain("Agent Frameworks");
				await press("right");
				await press("right");
				await press("right");
				expect(setup.captureCharFrame()).toContain("Component Libraries");
				await press("enter");
				expect(setup.captureCharFrame()).toContain("ENTRY DETAIL");
				expect(setup.captureCharFrame()).toContain("Vector Search");
				await press("i");
				expect(setup.captureCharFrame()).toContain(
					"Installed one file in /project.",
				);
			},
			async (setup) => {
				await new Promise((resolve) => setTimeout(resolve, 0));
				await setup.renderOnce();
			},
		);
	});
});
