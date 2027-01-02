// Scrape, discovery settings, theme, search, tool request and library folder flows.

import assert from "node:assert/strict";
import { stderr } from "node:process";
import {
	flow,
	nextOutput,
	pageErrors,
	pageForRole,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import {
	answerConfirmDialog,
	waitForMockState,
	waitForText,
} from "./admin-workflows.page-helpers.mjs";
import { state } from "./admin-workflows.state.mjs";

// The source cards of the admin scrape page: card title and API kind.
const SCRAPE_SOURCES = [
	["GitHub stars", "github"],
	["Discord", "discord"],
	["Telegram", "telegram"],
];

// The card of a scrape source, found from its exact title.
function sourceCard(page, title) {
	return page.getByText(title, { exact: true }).locator("xpath=../..");
}

export function registerDiscoveryFlows() {
	flow(
		"runs a real scrape trigger and checks the returned job result",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/scrape`, { waitUntil: "load" });
			await page.getByRole("heading", { name: "Scrape sources" }).waitFor();
			await page.getByRole("button", { name: "Scrape all" }).nth(0).click();
			await page.getByText("github job started").waitFor();
			await waitForMockState("the GitHub scrape trigger to reach the API", () =>
				state.apiCalls.includes("POST /api/admin/scrape/github-trigger")
			);
			await waitForMockState("the scrape status refresh to reach the API", () =>
				state.apiCalls.includes("GET /api/admin/scrape/status")
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/scrape/github-trigger"),
				true
			);
			assert.equal(
				state.apiCalls.includes("GET /api/admin/scrape/status"),
				true
			);
		}
	);

	flow(
		"runs source imports, URL paste, library import, backfill, and purge",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/scrape`, { waitUntil: "load" });
			await page.getByRole("heading", { name: "Scrape sources" }).waitFor();

			for (const [title, kind] of SCRAPE_SOURCES) {
				const card = sourceCard(page, title);
				await card.getByRole("button", { name: "10", exact: true }).click();
				await card.getByRole("button", { name: "Import", exact: true }).click();
				await waitForMockState(
					`${kind} import to reach the API`,
					() =>
						state.apiCalls.includes(`POST /api/admin/scrape/${kind}-import`) &&
						state.lastPayload?.count === 10
				);
				await card.getByText("Done. 2 imported", { exact: true }).waitFor();
			}

			for (const [title, kind] of SCRAPE_SOURCES) {
				const card = sourceCard(page, title);
				await card.getByRole("button", { name: "Scrape all" }).click();
				await waitForMockState(`${kind} scrape trigger to reach the API`, () =>
					state.apiCalls.includes(`POST /api/admin/scrape/${kind}-trigger`)
				);
				await page.getByText(new RegExp(`${kind} job started`, "i")).waitFor();
				assert.equal(
					state.apiCalls.includes(`POST /api/admin/scrape/${kind}-trigger`),
					true
				);
			}

			const textPaste = page.getByPlaceholder(
				"Paste any text containing URLs. Each URL is extracted and queued."
			);
			await textPaste.fill("Read https://one.example and https://two.example");
			await page.getByText("2 URLs detected").waitFor();
			await page.getByRole("button", { name: "Queue 2 URLs" }).click();
			await waitForMockState("pasted URLs to reach the API", () =>
				state.apiCalls.includes("POST /api/admin/scrape/text-paste")
			);
			assert.equal(
				state.lastPayload?.text,
				"Read https://one.example and https://two.example"
			);
			await page.getByText("Done. 2 new entries extracted.").waitFor();

			await page.getByLabel("Library name").fill("Regression UI Library");
			await page
				.getByLabel("Component index URL")
				.fill("https://ui.example.test/components");
			const librarySection = page
				.getByRole("heading", { name: "Component library" })
				.locator("xpath=..");
			await librarySection
				.getByRole("button", { name: "Import library" })
				.click();
			try {
				await waitForMockState(
					"the component library import to reach the API",
					() =>
						state.apiCalls.includes("POST /api/admin/scrape/component-library")
				);
			} catch (error) {
				const visibleState = await librarySection.innerText();
				const browserErrors = pageErrors.get(page) ?? [];
				throw new Error(
					`${error instanceof Error ? error.message : String(error)}\n` +
						`Visible component library state: ${visibleState}\n` +
						`Browser errors: ${browserErrors.join(" | ")}`
				);
			}
			assert.deepEqual(state.lastPayload, {
				componentsUrl: "https://ui.example.test/components",
				name: "Regression UI Library",
			});
			await librarySection
				.getByText("Done. 2 imported", { exact: true })
				.waitFor();

			const backfill = page
				.getByRole("heading", { name: "Image backfill" })
				.locator("xpath=..");
			await backfill.getByRole("button", { name: "25", exact: true }).click();
			await backfill.getByRole("button", { name: "Backfill" }).click();
			await waitForMockState(
				"the image backfill request to finish",
				() => state.backfill.processed === 25
			);
			assert.deepEqual(state.lastPayload, { limit: 25 });
			await backfill.getByText("25 checked").waitFor();

			await page
				.getByRole("button", { name: "Purge processed github" })
				.click();
			await answerConfirmDialog(page, { accept: true });
			await waitForMockState("the source purge request to reach the API", () =>
				state.apiCalls.includes("POST /api/admin/scrape/raw-sources/purge")
			);
			assert.deepEqual(state.lastPayload, {
				kind: "github",
				processed: "true",
			});
		}
	);

	flow(
		"persists public discovery view and centered-layout settings",
		async () => {
			const page = await pageForRole("user");
			try {
				await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
			} catch (error) {
				throw new Error(
					`Tools route failed. API calls: ${state.apiCalls.join(", ")}. Next output: ${nextOutput}. ${error instanceof Error ? error.message : String(error)}`
				);
			}
			await page.getByRole("heading", { name: "Tools" }).waitFor();
			await page
				.getByRole("link", { name: "Example tool Build faster" })
				.first()
				.waitFor();
			await page.waitForLoadState("networkidle", { timeout: 15_000 });

			const listButton = page.getByRole("button", { name: "List" });
			await listButton.click();
			const listState = {
				ariaPressed: await listButton.getAttribute("aria-pressed"),
				storedMode: await page.evaluate(() =>
					localStorage.getItem("discoveryViewMode")
				),
			};
			if (listState.ariaPressed !== "true" || listState.storedMode !== "list") {
				stderr.write(
					`[web-e2e] view selection state ${JSON.stringify(listState)}\n`
				);
			}
			await page.getByRole("button", { name: "List", pressed: true }).waitFor();
			await page
				.getByRole("button", { name: "Toggle centered layout" })
				.click();
			await page
				.getByRole("button", {
					name: "Toggle centered layout",
					pressed: true,
				})
				.waitFor();

			const storedPreferences = await page.evaluate(() => ({
				centered: localStorage.getItem("discoveryCentered"),
				viewMode: localStorage.getItem("discoveryViewMode"),
			}));
			assert.deepEqual(storedPreferences, {
				centered: "true",
				viewMode: "list",
			});

			await page.reload({ waitUntil: "domcontentloaded" });
			await page.getByRole("heading", { name: "Tools" }).waitFor();
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByRole("button", { name: "List", pressed: true }).waitFor();
			await page
				.getByRole("button", {
					name: "Toggle centered layout",
					pressed: true,
				})
				.waitFor();
			await page
				.getByRole("link", { name: "Example tool Build faster" })
				.first()
				.waitFor();
		}
	);

	flow(
		"changes and persists Light, Dark, and System theme choices",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
			await page.getByRole("heading", { name: "Tools" }).waitFor();
			await page
				.getByRole("button", { exact: true, name: "Account menu" })
				.click();
			await page.getByText("Theme", { exact: true }).waitFor();

			await page
				.getByRole("menuitemradio", { name: "Dark", exact: true })
				.click();
			await page.waitForFunction(
				() =>
					localStorage.getItem("theme") === "dark" &&
					document.documentElement.classList.contains("dark")
			);
			const darkBackground = await page
				.locator("body")
				.evaluate((element) => getComputedStyle(element).backgroundColor);

			await page
				.getByRole("menuitemradio", { name: "Light", exact: true })
				.click();
			await page.waitForFunction(
				() =>
					localStorage.getItem("theme") === "light" &&
					document.documentElement.classList.contains("light")
			);
			const lightBackground = await page
				.locator("body")
				.evaluate((element) => getComputedStyle(element).backgroundColor);
			assert.notEqual(darkBackground, lightBackground);

			await page
				.getByRole("menuitemradio", { name: "System", exact: true })
				.click();
			await page.waitForFunction(
				() =>
					localStorage.getItem("theme") === "system" &&
					document.documentElement.classList.contains(
						window.matchMedia("(prefers-color-scheme: dark)").matches
							? "dark"
							: "light"
					)
			);
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForFunction(
				() => localStorage.getItem("theme") === "system"
			);
			await page.getByRole("heading", { name: "Tools" }).waitFor();
		}
	);

	flow("opens global search and submits it with the keyboard", async () => {
		const page = await pageForRole(undefined);
		await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.getByRole("button", { exact: true, name: "Search" }).click();
		await page.getByRole("dialog").waitFor();
		const searchField = page.getByPlaceholder(
			"Search tools, skills, MCP servers, components..."
		);
		await searchField.waitFor();
		await searchField.fill("vector search");
		await searchField.press("Enter");
		await page.waitForURL(`${webUrl}/search?q=vector%20search`);
		await page
			.getByRole("link", { name: "Regression Search Tool" })
			.first()
			.waitFor();
		assert.equal(state.searchRequests[0], "vector search");

		await page.keyboard.press("Control+k");
		await page.getByRole("dialog").waitFor();
		await page.waitForFunction(() => {
			const input = document.querySelector(
				'input[placeholder="Search tools, skills, MCP servers, components..."]'
			);
			return document.activeElement === input;
		});
		await page.keyboard.press("Escape");
		await page.getByRole("dialog").waitFor({ state: "hidden" });
	});

	flow(
		"previews and submits a tool request from the footer dialog",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("button", { name: "Request a tool", exact: true })
				.click();
			const dialog = page.getByRole("dialog");
			await dialog.getByRole("heading", { name: "Request a tool" }).waitFor();
			await page
				.getByLabel("URL")
				.fill("https://candidate.example.test/vector-atlas");
			await page.getByText("Vector Atlas", { exact: true }).waitFor();
			await page
				.getByLabel("Note")
				.fill("Add this for vector search projects.");
			await dialog.getByRole("button", { name: "Submit request" }).click();
			await waitForText(page, "Request sent");
			await dialog.waitFor({ state: "hidden" });
			assert.deepEqual(state.publicToolRequestPreviews, [
				{ url: "https://candidate.example.test/vector-atlas" },
			]);
			assert.deepEqual(state.publicToolRequests, [
				{
					kind: "tool",
					ogDescription: "A focused tool for vector search workflows.",
					ogImage: "https://preview.example.test/tool.png",
					ogTitle: "Vector Atlas",
					note: "Add this for vector search projects.",
					url: "https://candidate.example.test/vector-atlas",
				},
			]);
		}
	);

	flow(
		"keeps failed tool requests open and allows a successful retry",
		async () => {
			const page = await pageForRole("user");
			state.publicToolRequestFailure = true;
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("button", { name: "Request a tool", exact: true })
				.click();
			const dialog = page.getByRole("dialog");
			await page
				.getByLabel("URL")
				.fill("https://candidate.example.test/vector-atlas");
			await page.getByText("Vector Atlas", { exact: true }).waitFor();
			await page.getByLabel("Note").fill("Keep the failed request for retry.");
			await dialog.getByRole("button", { name: "Submit request" }).click();
			await waitForText(page, "Failed to submit. Please try again.");
			assert.equal(await dialog.isVisible(), true);
			assert.equal(
				await page.getByLabel("Note").inputValue(),
				"Keep the failed request for retry."
			);
			assert.equal(state.publicToolRequests.length, 0);

			state.publicToolRequestFailure = false;
			await dialog.getByRole("button", { name: "Submit request" }).click();
			await waitForText(page, "Request sent");
			await dialog.waitFor({ state: "hidden" });
			assert.equal(state.publicToolRequestSubmissions.length, 2);
			assert.equal(state.publicToolRequests.length, 1);
		}
	);

	flow(
		"creates library folders, filters saved entries, and deletes a folder",
		async () => {
			state.subscriptionTier = "pro";
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/library`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { level: 1, name: "Saved" }).waitFor();
			await page
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Example MCP", exact: true })
				.waitFor();

			const folderFilter = page.getByRole("button", {
				name: "Build tools 1",
			});
			await folderFilter.click();
			await page
				.getByRole("button", { name: "Build tools 1", pressed: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Example MCP", exact: true })
				.waitFor({ state: "hidden" });

			await page.getByRole("button", { name: "New folder" }).click();
			await page.getByPlaceholder("Folder name").fill("Regression folder");
			await page.getByRole("button", { name: "Create folder" }).click();
			await page.getByRole("button", { name: "Regression folder 0" }).waitFor();
			await waitForMockState("the new library folder to persist", () =>
				state.collections.some(
					(collection) => collection.name === "Regression folder"
				)
			);

			await page
				.getByRole("button", { name: "More for Regression folder" })
				.click();
			await page.getByRole("menuitem", { name: "Delete folder" }).click();
			const question = page.getByRole("alertdialog", {
				name: "Delete this folder?",
			});
			await question
				.getByText("Everything in it stays in Saved.", { exact: false })
				.waitFor();
			await question.getByRole("button", { name: "Delete folder" }).click();
			await page
				.getByRole("button", { name: "Regression folder 0" })
				.waitFor({ state: "hidden" });
			assert.equal(
				state.collections.some(
					(collection) => collection.name === "Regression folder"
				),
				false
			);
			assert.equal(
				state.apiCalls.includes("DELETE /api/library/collections/collection-2"),
				true
			);
		}
	);
}
