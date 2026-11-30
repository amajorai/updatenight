// Admin news bulk, data grid and publisher brand flows.

import assert from "node:assert/strict";
import { stderr } from "node:process";
import {
	DELETE_BRAND_CONFIRMATION,
	SORT_MENU_NAME,
} from "./admin-workflows.constants.mjs";
import { flow, pageForRole, webUrl } from "./admin-workflows.fixture.mjs";
import {
	answerConfirmDialog,
	exerciseAdminGridSettings,
	selectFirstDataRow,
	waitForMockState,
} from "./admin-workflows.page-helpers.mjs";
import {
	seedBrand,
	seedCancelSponsorship,
	seedClaim,
	seedEntry,
	seedNews,
	seedOtherUser,
	seedRejectClaim,
	seedSecondNews,
	seedSponsorship,
	seedToolRequest,
	seedUser,
} from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export function registerGridFlows() {
	flow("runs the news bulk process, publish, and delete controls", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/news`, { waitUntil: "load" });
		await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
		await page.getByText(seedNews.title).waitFor();
		const newsRow = page.getByRole("row").filter({ hasText: seedNews.title });

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Process AI" }).click();
		await waitForMockState(
			"the selected news item to finish processing",
			() => state.news[0]?.aiProcessed === true
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/news/bulk-process"),
			true
		);

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Publish", exact: true }).click();
		await waitForMockState(
			"the selected news item to be published",
			() => state.news[0]?.status === "published"
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/news/bulk-publish"),
			true
		);

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Delete", exact: true }).click();
		await answerConfirmDialog(page, { accept: true });
		await waitForMockState(
			"the selected news item to be deleted",
			() => state.news.length === 0
		);
		await newsRow.waitFor({ state: "hidden" });
		assert.equal(
			state.apiCalls.includes("POST /api/admin/news/bulk-delete"),
			true
		);
	});

	flow("filters, sorts, and changes visible news columns", async () => {
		state.news = [
			{
				...seedNews,
				topics: [...seedNews.topics],
				title: "Zebra product update",
			},
			{ ...seedSecondNews, topics: [...seedSecondNews.topics] },
		];
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/news`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
		await page.getByText("Zebra product update").waitFor();
		await page.getByText("Alpha product update").waitFor();

		const sortMenu = page.getByRole("button", { name: SORT_MENU_NAME });
		await sortMenu.click();
		await page.getByRole("button", { name: "Add sort" }).click();
		await page
			.getByRole("row")
			.nth(1)
			.getByText("Alpha product update")
			.waitFor();
		await sortMenu.click();
		await page
			.getByRole("button", { name: "Reset sorting" })
			.dispatchEvent("click");
		await page
			.getByRole("row")
			.nth(1)
			.getByText("Zebra product update")
			.waitFor();
		await page.keyboard.press("Escape");

		await page.getByRole("button", { name: "Filter" }).click();
		await page.getByRole("button", { name: "Add filter" }).click();
		const filterDialog = page.getByRole("dialog", { name: "Filter by" });
		assert.equal(
			(
				await filterDialog.locator('button[id$="-field-trigger"]').innerText()
			).trim(),
			"Title"
		);
		await page.getByPlaceholder("Value").fill("Alpha product update");
		await page
			.getByRole("row")
			.filter({ hasText: "Zebra product update" })
			.waitFor({ state: "hidden" });
		try {
			await page
				.getByRole("row")
				.filter({ hasText: "Alpha product update" })
				.waitFor({ timeout: 3000 });
		} catch (error) {
			stderr.write(
				`[web-e2e] filter value=${await page.getByPlaceholder("Value").inputValue()}; body=${(await page.locator("body").innerText()).slice(0, 1200)}\n`
			);
			throw error;
		}
		await page
			.getByRole("button", { name: "Reset filters" })
			.dispatchEvent("click");
		await page.getByText("Zebra product update").waitFor();
		await page.keyboard.press("Escape");

		const zebraRow = page
			.getByRole("row")
			.filter({ hasText: "Zebra product update" });
		const sourceCell = zebraRow.getByText("Example News", { exact: true });
		await sourceCell.waitFor();
		const columnsMenu = page.getByRole("combobox", { name: "Toggle columns" });
		await columnsMenu.click();
		await page.getByPlaceholder("Search columns...").waitFor();
		await page
			.getByRole("option", { name: "Source", exact: true })
			.dispatchEvent("click");
		await sourceCell.waitFor({ state: "hidden" });
		await columnsMenu.click();
		await page
			.getByRole("option", { name: "Source", exact: true })
			.dispatchEvent("click");
		await sourceCell.waitFor();
	});

	flow(
		"filters, sorts, and changes columns on every admin data grid",
		async () => {
			state.entries.push({
				...seedEntry,
				_id: "entry-alpha",
				description: "An alpha entry for the admin data-grid check.",
				name: "Alpha Regression Entry",
				slug: "alpha-regression-entry",
			});
			state.brands[0] = {
				...state.brands[0],
				description: "A row used to verify brand grid settings.",
				name: "Zebra Studio",
			};
			state.brands.push({
				...seedBrand,
				_id: "brand-alpha",
				name: "Alpha Publisher",
				slug: "alpha-publisher",
			});
			state.claims = [
				{ ...seedClaim, brandName: "Example Publisher" },
				{
					...seedRejectClaim,
					brandName: "Alpha Publisher",
					status: "approved",
				},
			];
			state.toolRequests.push({
				...seedToolRequest,
				_id: "request-alpha",
				publisherName: "Alpha Publisher",
				url: "https://alpha.example.test/tool",
			});
			state.sponsorships = [
				{ ...seedCancelSponsorship },
				{ ...seedSponsorship },
			];
			state.users = [{ ...seedUser }, { ...seedOtherUser }];

			const page = await pageForRole("admin");
			const grids = [
				{
					columnName: "Name",
					filterField: "Name",
					filterValue: "Alpha Regression Entry",
					filteredValue: seedEntry.name,
					initialFirst: seedEntry.name,
					path: "/admin/entries",
					sortField: "Name",
					sortedFirst: "Alpha Regression Entry",
				},
				{
					columnName: "Name",
					filterField: "Name",
					filterValue: "Alpha Publisher",
					filteredValue: "Zebra Studio",
					initialFirst: "Zebra Studio",
					path: "/admin/brands",
					sortField: "Name",
					sortedFirst: "Alpha Publisher",
				},
				{
					columnName: "Publisher",
					filterField: "Publisher",
					filterValue: "Alpha Publisher",
					filteredValue: seedClaim.brandName,
					initialFirst: seedClaim.brandName,
					path: "/admin/brand-claims",
					sortField: "Publisher",
					sortedFirst: "Alpha Publisher",
				},
				{
					columnName: "Publisher",
					filterField: "Publisher",
					filterValue: "Alpha Publisher",
					filteredValue: seedToolRequest.publisherName,
					initialFirst: seedToolRequest.publisherName,
					path: "/admin/requests",
					sortField: "Publisher",
					sortedFirst: "Alpha Publisher",
				},
				{
					columnName: "Company",
					filterField: "Company",
					filterValue: seedSponsorship.companyName,
					filteredValue: seedCancelSponsorship.companyName,
					initialFirst: seedCancelSponsorship.companyName,
					path: "/admin/sponsorships",
					sortField: "Company",
					sortedFirst: seedSponsorship.companyName,
				},
				{
					columnName: "Email",
					filterField: "Email",
					filterValue: seedOtherUser.email,
					filteredValue: seedUser.email,
					initialFirst: seedUser.email,
					path: "/admin/users",
					sortField: "Email",
					sortedFirst: seedOtherUser.email,
				},
			];

			for (const grid of grids) {
				try {
					await exerciseAdminGridSettings(page, grid);
				} catch (error) {
					const message =
						error instanceof Error ? error.message : String(error);
					throw new Error(`Admin grid ${grid.path} failed: ${message}`);
				}
			}
		}
	);

	flow(
		"creates a brand and verifies it from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brands`, { waitUntil: "load" });
			await page
				.getByRole("heading", { level: 1, name: "Publishers" })
				.waitFor();
			await page.getByText(seedBrand.name, { exact: true }).waitFor();

			await page.getByRole("button", { name: "New brand" }).click();
			const createDialog = page.getByRole("dialog", { name: "New Brand" });
			await createDialog.getByLabel("Name").fill("Regression Brand");
			await createDialog
				.getByLabel("Website")
				.fill("https://brand.example.test");
			await createDialog
				.getByLabel("Description")
				.fill("Created through the admin form.");
			await createDialog.getByRole("button", { name: "Create" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await page.getByText("Regression Brand").waitFor();
			assert.equal(state.brands.length, 2);

			await page
				.getByText(seedBrand.name, { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Edit" }).click();
			const editDialog = page.getByRole("dialog", { name: "Edit Brand" });
			await editDialog.getByLabel("Name").fill("Renamed Publisher");
			await editDialog.getByRole("button", { name: "Save" }).click();
			await waitForMockState(
				"the brand update to persist",
				() =>
					state.brands.find((brand) => brand._id === seedBrand._id)?.name ===
					"Renamed Publisher"
			);
			await page.getByText("Renamed Publisher", { exact: true }).waitFor();

			await page
				.getByText("Renamed Publisher", { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Verify brand" }).click();
			await waitForMockState(
				"the brand verification to persist",
				() =>
					state.brands.find((brand) => brand._id === seedBrand._id)?.verified
			);
			const verifiedBrand = state.brands.find(
				(brand) => brand._id === seedBrand._id
			);
			assert.equal(verifiedBrand?.verified, true);
			assert.equal(
				state.apiCalls.includes("PATCH /api/admin/brands/brand-1"),
				true
			);

			await page.route(
				"**/api/brands/example-publisher/logo",
				async (route) => {
					state.apiCalls.push("POST /api/brands/example-publisher/logo");
					state.logoUploads.push({ name: "logo.png", type: "image/png" });
					const brand = state.brands.find((item) => item._id === seedBrand._id);
					if (brand) {
						brand.logo = "https://example.test/logo.png";
					}
					await route.fulfill({
						body: JSON.stringify({ logo: brand?.logo, ok: true }),
						contentType: "application/json",
						status: 200,
					});
				}
			);
			await page
				.getByText("Renamed Publisher", { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Upload logo" }).click();
			await page.locator('input[type="file"]').setInputFiles({
				buffer: Buffer.from("iVBORw0KGgo=", "base64"),
				mimeType: "image/png",
				name: "logo.png",
			});
			await waitForMockState(
				"the brand logo upload to reach the API",
				() => state.logoUploads.length === 1
			);
			assert.equal(
				state.brands.find((brand) => brand._id === seedBrand._id)?.logo,
				"https://example.test/logo.png"
			);

			await page
				.getByText("Regression Brand", { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
			const deleteDialog = page.getByRole("dialog", { name: "Delete brand" });
			await deleteDialog
				.getByRole("button", { name: "Delete", exact: true })
				.click();
			await waitForMockState(
				"the brand deletion to persist",
				() => !state.brands.some((brand) => brand.name === "Regression Brand")
			);
			await page.getByText("Regression Brand", { exact: true }).waitFor({
				state: "hidden",
			});
		}
	);

	flow(
		"bulk-verifies and permanently deletes selected publisher brands",
		async () => {
			state.brands.push({
				...seedBrand,
				_id: "brand-2",
				name: "Second Publisher",
				slug: "second-publisher",
				verified: false,
			});
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brands`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedBrand.name, { exact: true }).waitFor();
			await page.getByText("Second Publisher", { exact: true }).waitFor();

			await selectFirstDataRow(page);
			await page
				.getByRole("checkbox", { name: "Select row", exact: true })
				.last()
				.locator("xpath=../label")
				.click();
			await page.getByText("2 selected").waitFor();
			await page.getByRole("button", { name: "Verify", exact: true }).click();
			await waitForMockState("both publisher verifications to persist", () =>
				state.brands.every((brand) => brand.verified)
			);
			for (const name of [seedBrand.name, "Second Publisher"]) {
				const row = page.getByRole("row").filter({ hasText: name });
				await row.getByText(name, { exact: true }).click({ button: "right" });
				await page.getByRole("menuitem", { name: "Edit" }).waitFor();
				assert.equal(
					await page.getByRole("menuitem", { name: "Verify brand" }).count(),
					0
				);
				await page.keyboard.press("Escape");
			}
			assert.equal(
				state.apiCalls.includes("POST /api/admin/brands/bulk-verify"),
				true
			);

			await page
				.getByRole("checkbox", { name: "Select row", exact: true })
				.last()
				.locator("xpath=../label")
				.click();
			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: false,
				text: DELETE_BRAND_CONFIRMATION,
			});
			assert.equal(
				state.brands.some((brand) => brand._id === "brand-2"),
				true
			);

			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: true,
				text: DELETE_BRAND_CONFIRMATION,
			});
			await waitForMockState(
				"the selected publisher deletion to persist",
				() => !state.brands.some((brand) => brand._id === "brand-2")
			);
			await page.getByText("Second Publisher", { exact: true }).waitFor({
				state: "hidden",
			});
			assert.equal(
				state.apiCalls.includes("POST /api/admin/brands/bulk-delete"),
				true
			);
		}
	);
}
