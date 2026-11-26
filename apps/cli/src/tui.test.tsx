import { describe, expect, test } from "bun:test";
import { act } from "react";
import type { CatalogApi, Entry, NewsItem } from "./api.ts";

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

describe("catalog TUI", () => {
	test("shows matching catalog entries after the user types a search", async () => {
		const [{ testRender }, { CatalogApp }] = await Promise.all([
			import("@opentui/react/test-utils"),
			import("./tui.tsx"),
		]);
		let setup: Awaited<ReturnType<typeof testRender>> | undefined;
		await act(async () => {
			setup = await testRender(
				<CatalogApp api={api} token={null} onQuit={() => {}} />,
				{ width: 100, height: 30 },
			);
			await setup.flush();
		});
		if (!setup) {
			throw new Error("TUI test renderer did not start.");
		}
		const currentSetup = setup;
		try {
			await act(async () => {
				currentSetup.mockInput.pressKey("v");
				await currentSetup.flush();
			});
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 500));
				await currentSetup.flush();
			});
			expect(currentSetup.captureCharFrame()).toContain("Vector Search");
		} finally {
			await act(async () => {
				currentSetup.renderer.destroy();
			});
		}
	});

	test("draws catalog text without its terminal control characters", async () => {
		const [{ testRender }, { CatalogApp }] = await Promise.all([
			import("@opentui/react/test-utils"),
			import("./tui.tsx"),
		]);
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
		let setup: Awaited<ReturnType<typeof testRender>> | undefined;
		await act(async () => {
			setup = await testRender(
				<CatalogApp api={hostileApi} token={null} onQuit={() => {}} />,
				{ width: 100, height: 30 },
			);
			await setup.flush();
		});
		if (!setup) {
			throw new Error("TUI test renderer did not start.");
		}
		const currentSetup = setup;
		try {
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 0));
				await currentSetup.flush();
			});
			const statusFrame = currentSetup.captureCharFrame();
			expect(statusFrame).toContain("News failed: offline]0;title for now");
			expect(statusFrame).not.toContain("\u001b");
			expect(statusFrame).not.toContain("\u0007");

			await act(async () => {
				currentSetup.mockInput.pressKey("v");
				await currentSetup.flush();
			});
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 500));
				await currentSetup.flush();
			});
			const listFrame = currentSetup.captureCharFrame();
			expect(listFrame).toContain("Vector[31m Search");
			expect(listFrame).toContain("Search2J vectorswith a small API");

			await act(async () => {
				currentSetup.mockInput.pressEnter();
			});
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 0));
				await currentSetup.renderOnce();
			});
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
		} finally {
			await act(async () => {
				currentSetup.renderer.destroy();
			});
		}
	});

	test("renders search, news, browse, and entry detail views", async () => {
		const [{ testRender }, { CatalogApp }] = await Promise.all([
			import("@opentui/react/test-utils"),
			import("./tui.tsx"),
		]);
		let setup: Awaited<ReturnType<typeof testRender>> | undefined;
		await act(async () => {
			setup = await testRender(
				<CatalogApp
					api={api}
					onInstall={async () => "Installed one file in /project."}
					token={null}
					onQuit={() => {}}
				/>,
				{ width: 100, height: 30 },
			);
			await new Promise((resolve) => setTimeout(resolve, 0));
			await setup.renderOnce();
		});
		if (!setup) {
			throw new Error("TUI test renderer did not start.");
		}
		const currentSetup = setup;
		const settle = async (): Promise<void> => {
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 0));
				await currentSetup.renderOnce();
			});
		};
		const press = async (name: string): Promise<void> => {
			await act(async () => {
				if (name === "tab") {
					currentSetup.mockInput.pressTab();
				} else if (name === "enter") {
					currentSetup.mockInput.pressEnter();
				} else if (
					name === "up" ||
					name === "down" ||
					name === "left" ||
					name === "right"
				) {
					currentSetup.mockInput.pressArrow(name);
				} else {
					currentSetup.mockInput.pressKey(name);
				}
			});
			await settle();
		};
		try {
			await settle();
			expect(currentSetup.captureCharFrame()).toContain("UPDATE NIGHT");
			expect(currentSetup.captureCharFrame()).toContain("Search");

			await press("tab");
			expect(currentSetup.captureCharFrame()).toContain("AI News");
			expect(currentSetup.captureCharFrame()).toContain(
				"A new AI developer release",
			);

			await press("tab");
			expect(currentSetup.captureCharFrame()).toContain("Kind: Tools");
			expect(currentSetup.captureCharFrame()).toContain("Agent Frameworks");
			await press("right");
			await press("right");
			await press("right");
			expect(currentSetup.captureCharFrame()).toContain("Component Libraries");
			await press("enter");
			expect(currentSetup.captureCharFrame()).toContain("ENTRY DETAIL");
			expect(currentSetup.captureCharFrame()).toContain("Vector Search");
			await press("i");
			expect(currentSetup.captureCharFrame()).toContain(
				"Installed one file in /project.",
			);
		} finally {
			await act(async () => {
				currentSetup.renderer.destroy();
			});
		}
	});
});
