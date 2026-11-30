// Admin catalog entry, update request and news item flows.

import assert from "node:assert/strict";
import { stderr } from "node:process";
import {
	DELETE_ENTRY_CONFIRMATION,
	UPDATE_REQUEST_MENU_NAME,
} from "./admin-workflows.constants.mjs";
import {
	flow,
	pageErrors,
	pageForRole,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import {
	answerConfirmDialog,
	waitForMockState,
	waitForText,
} from "./admin-workflows.page-helpers.mjs";
import { seedEntry, seedNews } from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export function registerEntryFlows() {
	flow(
		"publishes a draft catalog entry from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/entries`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByRole("heading", { name: "Entries" }).waitFor();
			await page.getByText(seedEntry.name).waitFor();
			await page.getByText(seedEntry.name).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Publish" }).click();
			const entryRow = page
				.getByRole("row")
				.filter({ hasText: seedEntry.name });
			try {
				await entryRow
					.getByText("Published", { exact: true })
					.first()
					.waitFor();
			} catch (error) {
				stderr.write(
					`[web-e2e] entry status=${state.entries[0]?.status}; api=${state.apiCalls.join(", ")}; pageErrors=${pageErrors.get(page).join(" | ")}\n`
				);
				throw error;
			}
			await waitForMockState(
				"the entry publish request to persist",
				() => state.entries[0]?.status === "published"
			);
			assert.equal(state.entries[0]?.status, "published");
			assert.equal(
				state.apiCalls.includes("PATCH /api/admin/entries/entry-1"),
				true
			);

			const entryListReadsBeforeEdit = state.apiCalls.filter(
				(call) => call === "GET /api/admin/entries"
			).length;
			await page.getByText(seedEntry.name).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Edit full form" }).click();
			const editDialog = page.getByRole("dialog", {
				name: `Edit entry: ${seedEntry.name}`,
			});
			await editDialog.getByLabel("Name").fill("Renamed example tool");
			await editDialog.getByLabel("Categories").fill("AI, regression");
			await editDialog.getByLabel("Tags").fill("tested, durable");
			await editDialog.getByText("Body (detailed write-up)").click();
			await editDialog
				.getByLabel("Overview")
				.fill("Updated from the admin editor.");
			await editDialog
				.getByLabel("Key Features")
				.fill("Reliable updates\nSaved body fields");
			await editDialog.getByRole("button", { name: "Save changes" }).click();
			await editDialog.waitFor({ state: "hidden" });
			await waitForMockState(
				"the full entry edit to persist",
				() => state.entries[0]?.name === "Renamed example tool"
			);
			assert.deepEqual(state.entries[0]?.categories, ["AI", "regression"]);
			assert.deepEqual(state.entries[0]?.tags, ["tested", "durable"]);
			assert.deepEqual(state.entries[0]?.body, {
				gettingStarted: "Initial setup",
				keyFeatures: ["Reliable updates", "Saved body fields"],
				limitations: "Initial limitation",
				overview: "Updated from the admin editor.",
				useCases: "Initial use case",
			});
			await waitForMockState(
				"the entry list to refresh after editing",
				() =>
					state.apiCalls.filter((call) => call === "GET /api/admin/entries")
						.length > entryListReadsBeforeEdit
			);
			await waitForText(page, "Renamed example tool");

			await page.getByText("Renamed example tool").click({ button: "right" });
			await page.getByRole("menuitem", { name: "Process AI" }).click();
			await waitForMockState(
				"the entry AI processing request to persist",
				() => state.entries[0]?.aiProcessed === true
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/entries/entry-1/process"),
				true
			);

			await page.getByText("Renamed example tool").click({ button: "right" });
			await page.getByRole("menuitem", { name: "Archive" }).click();
			await waitForMockState(
				"the entry archive request to persist",
				() => state.entries[0]?.status === "archived"
			);
			const updatedEntryRow = page
				.getByRole("row")
				.filter({ hasText: "Renamed example tool" });
			await updatedEntryRow.getByText("Archived", { exact: true }).waitFor();
		}
	);

	flow(
		"creates an entry and runs selected bulk process, publish, archive, and delete actions",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/entries`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByRole("heading", { name: "Entries" }).waitFor();

			await page.getByRole("button", { name: "+ New entry" }).click();
			const createDialog = page.getByRole("dialog", { name: "New entry" });
			await createDialog.getByLabel("Name").fill("Bulk regression tool");
			await createDialog
				.getByLabel("Tagline")
				.fill("A catalog entry used by the bulk workflow test.");
			await createDialog
				.getByLabel("Homepage URL")
				.fill("https://bulk.example.test");
			await createDialog.getByLabel("Categories").fill("testing, regression");
			await createDialog.getByLabel("Tags").fill("browser, persisted");
			await createDialog.getByRole("button", { name: "Create entry" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await waitForMockState("the new admin entry to persist", () =>
				state.entries.some((entry) => entry.name === "Bulk regression tool")
			);
			const createdEntry = state.entries.find(
				(entry) => entry.name === "Bulk regression tool"
			);
			assert.equal(createdEntry?.slug, "bulk-regression-tool");
			assert.deepEqual(createdEntry?.categories, ["testing", "regression"]);
			assert.deepEqual(createdEntry?.tags, ["browser", "persisted"]);
			assert.equal(state.apiCalls.includes("POST /api/admin/entries"), true);

			await page.getByText("Bulk regression tool").waitFor();
			const entryNames = [seedEntry.name, "Bulk regression tool"];
			const selectEntries = async () => {
				for (const name of entryNames) {
					const row = page.getByRole("row").filter({ hasText: name });
					await row
						.getByRole("checkbox", { name: "Select row" })
						.locator("xpath=../label")
						.click();
				}
			};

			await selectEntries();
			await page.getByText("2 selected").waitFor();
			await page.getByRole("button", { name: "Process AI" }).click();
			await waitForMockState(
				"bulk AI processing to persist for both entries",
				() => state.entries.every((entry) => entry.aiProcessed === true)
			);
			assert.deepEqual(state.lastPayload?.ids, ["entry-1", "entry-2"]);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/entries/bulk-process"),
				true
			);

			await selectEntries();
			await page.getByRole("button", { name: "Publish", exact: true }).click();
			await waitForMockState("bulk publishing to persist", () =>
				state.entries.every((entry) => entry.status === "published")
			);
			for (const name of entryNames) {
				await page
					.getByRole("row")
					.filter({ hasText: name })
					.getByText("Published", { exact: true })
					.waitFor();
			}

			await selectEntries();
			await page.getByRole("button", { name: "Archive", exact: true }).click();
			await waitForMockState("bulk archiving to persist", () =>
				state.entries.every((entry) => entry.status === "archived")
			);
			for (const name of entryNames) {
				await page
					.getByRole("row")
					.filter({ hasText: name })
					.getByText("Archived", { exact: true })
					.waitFor();
			}

			await page
				.getByRole("row")
				.filter({ hasText: "Bulk regression tool" })
				.getByRole("checkbox", { name: "Select row" })
				.locator("xpath=../label")
				.click();
			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: false,
				text: DELETE_ENTRY_CONFIRMATION,
			});
			assert.equal(
				state.entries.some((entry) => entry.name === "Bulk regression tool"),
				true
			);

			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: true,
				text: DELETE_ENTRY_CONFIRMATION,
			});
			await waitForMockState(
				"the selected entry deletion to persist",
				() =>
					!state.entries.some((entry) => entry.name === "Bulk regression tool")
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/entries/bulk-hard-delete"),
				true
			);
		}
	);

	flow(
		"resolves and dismisses entry update requests from the admin review dialog",
		async () => {
			state.entries[0].pendingRequests = 2;
			state.updateRequests = [
				{
					_id: "update-1",
					comment: "The listed price is out of date.",
					createdAt: "2030-01-03T00:00:00.000Z",
					entryId: "entry-1",
					reasons: ["wrong-pricing"],
					status: "pending",
				},
				{
					_id: "update-2",
					comment: "The main link now redirects.",
					createdAt: "2030-01-04T00:00:00.000Z",
					entryId: "entry-1",
					reasons: ["broken-links"],
					status: "pending",
				},
			];
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/entries`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedEntry.name).waitFor();
			await page.getByText(seedEntry.name).click({ button: "right" });
			await page
				.getByRole("menuitem", { name: UPDATE_REQUEST_MENU_NAME, exact: true })
				.click();

			const dialog = page.getByRole("dialog", {
				name: "Update requests for Example tool",
			});
			await dialog.getByText("The listed price is out of date.").waitFor();
			await dialog
				.getByRole("button", { name: "Mark resolved" })
				.first()
				.click();
			await dialog.getByText("resolved", { exact: true }).waitFor();
			await waitForMockState(
				"the entry request resolution to persist",
				() => state.updateRequests[0]?.status === "resolved"
			);
			assert.equal(
				state.apiCalls.includes(
					"PATCH /api/admin/entries/_/update-requests/update-1"
				),
				true
			);

			await dialog.getByRole("button", { name: "Dismiss" }).click();
			await dialog.getByText("dismissed", { exact: true }).waitFor();
			await waitForMockState(
				"the entry request dismissal to persist",
				() => state.updateRequests[1]?.status === "dismissed"
			);
			assert.equal(
				state.apiCalls.includes(
					"PATCH /api/admin/entries/_/update-requests/update-2"
				),
				true
			);
		}
	);

	flow(
		"creates, edits, publishes, and deletes a news item through the page",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/news`, { waitUntil: "load" });
			await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
			await page.getByText(seedNews.title).waitFor();

			await page.getByRole("button", { name: "+ New item" }).click();
			const createDialog = page.getByRole("dialog", { name: "New news item" });
			await createDialog.getByLabel("Title").fill("New regression news item");
			await createDialog.getByLabel("Summary").fill("A tested news summary.");
			await createDialog
				.getByLabel("Source URL")
				.fill("https://example.test/new-story");
			await createDialog.getByLabel("Source name").fill("Test Source");
			await createDialog.getByLabel("Topics").fill("testing, release");
			await createDialog.getByRole("button", { name: "Create" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await page.getByText("New regression news item").waitFor();

			const createdItem = state.news.find(
				(item) => item.title === "New regression news item"
			);
			assert.deepEqual(createdItem?.topics, ["testing", "release"]);

			await page
				.getByText("New regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Process AI" }).click();
			await waitForMockState(
				"the news AI processing request to persist",
				() => createdItem?.aiProcessed === true
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/news/news-2/process"),
				true
			);

			await page
				.getByText("New regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Publish" }).click();
			const createdRow = page
				.getByRole("row")
				.filter({ hasText: "New regression news item" });
			await createdRow.getByText("Published", { exact: true }).waitFor();
			await waitForMockState(
				"the news publish request to persist",
				() => createdItem?.status === "published"
			);
			assert.equal(createdItem?.status, "published");

			await page
				.getByText("New regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Edit" }).click();
			const editDialog = page.getByRole("dialog", {
				name: "Edit news item: New regression news item",
			});
			await editDialog.getByLabel("Title").fill("Updated regression news item");
			await editDialog.getByRole("button", { name: "Save changes" }).click();
			await page.getByText("Updated regression news item").waitFor();
			assert.equal(createdItem?.title, "Updated regression news item");

			await page
				.getByText("Updated regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Unpublish" }).click();
			await waitForMockState(
				"the news item to be unpublished",
				() => createdItem?.status === "draft"
			);
			const updatedRow = page
				.getByRole("row")
				.filter({ hasText: "Updated regression news item" });
			await updatedRow.getByText("Draft", { exact: true }).waitFor();

			await page
				.getByText("Updated regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Publish" }).click();
			await waitForMockState(
				"the news item to be republished",
				() => createdItem?.status === "published"
			);

			await page
				.getByText("Updated regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, { accept: true });
			await page.getByText("Updated regression news item").waitFor({
				state: "hidden",
			});
			await waitForMockState(
				"the news delete request to persist",
				() => !state.news.some((item) => item._id === createdItem?._id)
			);
			assert.equal(
				state.news.some((item) => item._id === createdItem?._id),
				false
			);
		}
	);
}
