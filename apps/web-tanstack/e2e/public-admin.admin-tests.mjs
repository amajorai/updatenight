// Admin tests of public-admin.spec.mjs, registered after the public and account tests.

import { expect, test } from "playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	addSessionCookie,
	e2eState,
	gridBodyRows,
	openGridRowMenu,
	waitForReactHandler,
	waitForReactHydration,
} from "./public-admin.fixture.mjs";

export function registerAdminTests() {
	test("admin entries create and edit entries, publish a draft, and resolve its update request", async ({ page }) => {
		await addSessionCookie(page, "admin");
		await page.goto("/admin/entries");
		await expect(page.getByRole("heading", { name: "Entries" })).toBeVisible();
		const rows = gridBodyRows(page);
		await waitForReactHandler(page, page.getByRole("grid", { name: "Data grid" }));
		await expect(rows).toHaveCount(2, { timeout: 30_000 });

		const newEntryButton = page.getByRole("button", { name: /New entry/ });
		await waitForReactHandler(page, newEntryButton);
		await newEntryButton.click();
		const createDialog = page.getByRole("dialog", { name: "New entry" });
		await createDialog.locator("#f-name").fill("E2E Admin Created Tool");
		await createDialog.locator("#f-tagline").fill("Created through the admin form.");
		await createDialog.locator("#f-homepageUrl").fill("https://example.test/e2e-admin-created");
		await createDialog.locator("#f-status").selectOption("draft");
		await createDialog.getByRole("button", { name: "Create entry" }).click();
		await expect(rows).toHaveCount(3);
		await expect(rows.filter({ hasText: "E2E Admin Created Tool" })).toBeVisible();
		await expect.poll(() => e2eState.entries.find((entry) => entry.slug === "e2e-admin-created-tool")?.status).toBe("draft");

		let draftRow = await openGridRowMenu(page, "Admin Fixture Tool");
		await page.getByRole("menuitem", { name: "Edit full form" }).click();
		const editDialog = page.getByRole("dialog", { name: /Edit entry: Admin Fixture Tool/ });
		await editDialog.locator("#f-tagline").fill("Edited through the admin form.");
		await editDialog.getByRole("button", { name: "Save changes" }).click();
		await expect.poll(() => e2eState.entries.find((entry) => entry._id === "fixture-entry-draft")?.tagline).toBe("Edited through the admin form.");
		await expect(draftRow).toContainText("Edited through the admin form.");

		draftRow = await openGridRowMenu(page, "Admin Fixture Tool");
		await page.getByRole("menuitem", { name: "Publish" }).click();
		await expect.poll(() => e2eState.entries.find((entry) => entry._id === "fixture-entry-draft")?.status).toBe("published");
		await expect(draftRow).toContainText("Published");

		draftRow = await openGridRowMenu(page, "Admin Fixture Tool");
		await page.getByRole("menuitem", { name: "Update requests" }).click();
		const requestsDialog = page.getByRole("dialog", { name: /Update requests/ });
		await expect(requestsDialog.getByText("The listed price is out of date.")).toBeVisible();
		await requestsDialog.getByRole("button", { name: "Mark resolved" }).click();
		await expect.poll(() => e2eState.updateRequests.find((request) => request._id === "entry-request-1")?.status).toBe("resolved");
		await expect(requestsDialog.getByText("resolved", { exact: true })).toBeVisible();
	});

	test("admin brands create, upload, edit, and delete a brand", async ({ page }) => {
		await addSessionCookie(page, "admin");
		await page.goto("/admin/brands");
		await waitForReactHandler(page, page.getByRole("button", { name: "New brand" }));
		await expect(page.getByRole("heading", { name: "Brands" })).toBeVisible();
		const rows = gridBodyRows(page);
		await expect(rows).toHaveCount(0);

		await page.getByRole("button", { name: "New brand" }).click();
		const createDialog = page.getByRole("dialog", { name: "New Brand" });
		await createDialog.locator("#b-name").fill("E2E Fixture Brand");
		await createDialog.locator("#b-website").fill("https://brand.example.test");
		await createDialog.locator("#b-desc").fill("Created by a browser regression flow.");
		await createDialog.getByRole("checkbox", { name: "Verified brand" }).click();
		await createDialog.getByRole("button", { name: "Create" }).click();

		let brandRow = rows.filter({ hasText: "E2E Fixture Brand" });
		await expect(brandRow).toBeVisible();
		await expect(brandRow).toContainText("e2e-fixture-brand");
		await expect.poll(() => e2eState.brands[0]).toMatchObject({
			name: "E2E Fixture Brand",
			slug: "e2e-fixture-brand",
			website: "https://brand.example.test",
			verified: true,
		});

		await openGridRowMenu(page, "E2E Fixture Brand");
		const chooserPromise = page.waitForEvent("filechooser");
		await page.getByRole("menuitem", { name: "Upload logo" }).click();
		const chooser = await chooserPromise;
		await chooser.setFiles({ name: "brand.png", mimeType: "image/png", buffer: Buffer.from("e2e brand logo") });
		await expect.poll(() => e2eState.brands[0]?.logo).toBe("https://example.test/brands/e2e-fixture-brand.png");
		await expect(brandRow.getByRole("img", { name: "E2E Fixture Brand" })).toHaveAttribute("src", "https://example.test/brands/e2e-fixture-brand.png");

		await openGridRowMenu(page, "E2E Fixture Brand");
		await page.getByRole("menuitem", { name: "Edit" }).click();
		const editDialog = page.getByRole("dialog", { name: "Edit Brand" });
		await editDialog.locator("#b-name").fill("E2E Updated Brand");
		await editDialog.getByRole("button", { name: "Save" }).click();
		brandRow = rows.filter({ hasText: "E2E Updated Brand" });
		await expect(brandRow).toBeVisible();
		await expect.poll(() => e2eState.brands[0]?.name).toBe("E2E Updated Brand");

		await openGridRowMenu(page, "E2E Updated Brand");
		await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
		const deleteDialog = page.getByRole("dialog", { name: "Delete brand" });
		await deleteDialog.getByRole("button", { name: "Delete", exact: true }).click();
		await expect(rows).toHaveCount(0);
		await expect.poll(() => e2eState.brands.length).toBe(0);
	});

	test("admin request review changes the request status and pending count", async ({ page }) => {
		await addSessionCookie(page, "admin");
		await page.goto("/admin/requests");
		await expect(page.getByRole("heading", { name: "Tool Requests" })).toBeVisible();
		await expect(page.getByText("1 pending · 1 total", { exact: true })).toBeVisible();
		const requestRow = await openGridRowMenu(page, "Requested Tool");
		await page.getByRole("menuitem", { name: "Mark reviewed" }).click();
		await expect(requestRow.getByText("Reviewed", { exact: true })).toBeVisible();
		await expect.poll(() => e2eState.toolRequests[0]?.status).toBe("reviewed");
		await expect(page.getByText("0 pending · 1 total", { exact: true })).toBeVisible();
		await openGridRowMenu(page, "Requested Tool");
		await expect(page.getByRole("menuitem", { name: "Open URL" })).toBeVisible();
		await expect(page.getByRole("menuitem", { name: "Mark reviewed" })).toHaveCount(0);
	});

	test("admin sponsorship cancellation changes the active sponsor to canceled", async ({ page }) => {
		const hydrationErrors = [];
		page.on("console", (message) => {
			if (message.type() === "error" && /hydration failed/i.test(message.text())) {
				hydrationErrors.push(message.text());
			}
		});
		await addSessionCookie(page, "admin");
		await page.goto("/admin/sponsorships");
		await waitForReactHydration(page);
		await expect(page.getByRole("heading", { name: "Sponsorships" })).toBeVisible();
		const sponsorRow = gridBodyRows(page).filter({ hasText: "Fixture Sponsor" });
		await expect(sponsorRow.getByText("Active", { exact: true })).toBeVisible();
		await openGridRowMenu(page, "Fixture Sponsor");
		await expect(page.getByRole("menuitem", { name: "Approve" })).toHaveCount(0);
		await page.getByRole("menuitem", { name: "Cancel", exact: true }).click();
		await expect.poll(() => e2eState.sponsorshipCancelAttempts).toEqual([
			{ cookie: "un_e2e_session=admin", payload: { ids: ["sponsorship-1"] } },
		]);
		await expect.poll(() => e2eState.sponsorships.find((sponsorship) => sponsorship._id === "sponsorship-1")?.status).toBe("canceled");
		await expect(e2eState.sponsorshipCancelRequests).toEqual([{ ids: ["sponsorship-1"] }]);
		await expect(sponsorRow.getByText("Canceled", { exact: true })).toBeVisible();
		const screenshotPath = path.join(
			path.dirname(fileURLToPath(import.meta.url)),
			"artifacts",
			"tanstack-admin-sponsorship-canceled.png",
		);
		await mkdir(path.dirname(screenshotPath), { recursive: true });
		await page.screenshot({ path: screenshotPath, fullPage: true });
		expect(hydrationErrors).toEqual([]);
	});

	test("admin user search, role, ban, session revoke, and account creation persist", async ({ page }) => {
		await addSessionCookie(page, "admin");
		await page.goto("/admin/users");
		await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
		await expect(gridBodyRows(page)).toHaveCount(3, { timeout: 30_000 });

		const createUserButton = page.getByRole("button", { name: "Create user" });
		await waitForReactHandler(page, createUserButton);
		await createUserButton.click();
		const createDialog = page.getByRole("dialog", { name: "Create user" });
		await createDialog.getByPlaceholder("Email").fill("created.admin-user@example.test");
		await createDialog.getByPlaceholder("Full name").fill("E2E Admin Created User");
		await createDialog.getByPlaceholder("Password").fill("correct-password");
		await createDialog.locator("select").selectOption("editor");
		await createDialog.getByRole("button", { name: "Create" }).click();
		await expect(gridBodyRows(page)).toHaveCount(4);
		await expect(createDialog).toBeHidden();
		await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);
		await expect(gridBodyRows(page).filter({ hasText: "created.admin-user@example.test" })).toBeVisible();
		await expect.poll(() => e2eState.users.find((user) => user.email === "created.admin-user@example.test")?.role).toBe("editor");

		const search = page.getByPlaceholder("Search by email…");
		await waitForReactHandler(page, search);
		await search.fill("member@example.test");
		const searchButton = page.getByRole("button", { name: "Search users" });
		await waitForReactHandler(page, searchButton);
		await expect(searchButton).toBeEnabled({ timeout: 30_000 });
		await searchButton.focus();
		await expect(searchButton).toBeFocused();
		await page.keyboard.press("Enter");
		await expect.poll(() => e2eState.userListQueries.at(-1)?.searchValue).toBe("member@example.test");
		const userRow = gridBodyRows(page).filter({ hasText: "E2E Member" });
		await expect(gridBodyRows(page)).toHaveCount(2);
		await expect(userRow).toBeVisible();

		await openGridRowMenu(page, "E2E Member");
		await expect(page.locator('[data-grid-popover]')).toBeVisible();
		await expect(page.getByRole("menuitem", { name: "Set role to editor" })).toBeVisible();
		await page.getByRole("menuitem", { name: "Set role to editor" }).click();
		await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.role).toBe("editor");
		await expect(userRow).toContainText("Editor");

		await openGridRowMenu(page, "E2E Member");
		await expect(page.getByRole("menuitem", { name: "Ban user" })).toBeVisible();
		await page.getByRole("menuitem", { name: "Ban user" }).click();
		const banDialog = page.getByRole("dialog", { name: "Ban user" });
		await banDialog.getByPlaceholder("Reason for ban…").fill("E2E policy review");
		await banDialog.getByRole("button", { name: "Ban user" }).click();
		await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.banned).toBe(true);
		await expect(userRow).toContainText("yes");

		await openGridRowMenu(page, "E2E Member");
		await expect(page.getByRole("menuitem", { name: "Unban" })).toBeVisible();
		await page.getByRole("menuitem", { name: "Unban" }).click();
		await expect.poll(() => e2eState.users.find((user) => user.id === "e2e-user")?.banned).toBe(false);
		await expect(userRow).toContainText("no");

		await openGridRowMenu(page, "E2E Member");
		await expect(page.getByRole("menuitem", { name: "View sessions" })).toBeVisible();
		await page.getByRole("menuitem", { name: "View sessions" }).click();
		const sessionsDialog = page.getByRole("dialog", { name: "Sessions" });
		await expect(sessionsDialog.getByText("TanStack E2E browser")).toBeVisible();
		await sessionsDialog.getByRole("button", { name: "Revoke" }).click();
		await expect(sessionsDialog.getByText("No active sessions.")).toBeVisible();
		await expect(e2eState.sessions.filter((session) => session.userId === "e2e-user")).toHaveLength(0);
		await sessionsDialog.locator('[data-slot="dialog-footer"]').getByRole("button", { name: "Close" }).click();
		await expect(sessionsDialog).toBeHidden();
		await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);

		await search.fill("admin@example.test");
		const adminSearchButton = page.getByRole("button", { name: "Search users" });
		await waitForReactHandler(page, adminSearchButton);
		await expect(adminSearchButton).toBeEnabled({ timeout: 30_000 });
		await adminSearchButton.focus();
		await expect(adminSearchButton).toBeFocused();
		await page.keyboard.press("Space");
		await expect.poll(() => e2eState.userListQueries.at(-1)?.searchValue).toBe("admin@example.test");
		await expect(gridBodyRows(page)).toHaveCount(1);
		await expect(gridBodyRows(page).first()).toContainText("admin@example.test");
	});

	test("admin bulk deletion removes the selected user and updates the grid", async ({ page }) => {
		await addSessionCookie(page, "admin");
		await page.goto("/admin/users");
		await expect(gridBodyRows(page)).toHaveCount(3, { timeout: 30_000 });
		const createUserButton = page.getByRole("button", { name: "Create user" });
		await waitForReactHandler(page, createUserButton);
		await createUserButton.click();
		const createDialog = page.getByRole("dialog", { name: "Create user" });
		await createDialog.getByPlaceholder("Email").fill("bulk-delete@example.test");
		await createDialog.getByPlaceholder("Full name").fill("Bulk Delete Fixture");
		await createDialog.getByPlaceholder("Password").fill("correct-password");
		await createDialog.getByRole("button", { name: "Create" }).click();
		await expect(gridBodyRows(page)).toHaveCount(4);
		await expect(createDialog).toBeHidden();
		await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCount(0);

		const search = page.getByPlaceholder("Search by email…");
		await waitForReactHandler(page, search);
		await search.fill("bulk-delete@example.test");
		const searchButton = page.getByRole("button", { name: "Search users" });
		await waitForReactHandler(page, searchButton);
		await expect(searchButton).toBeEnabled({ timeout: 30_000 });
		await searchButton.focus();
		await expect(searchButton).toBeFocused();
		await page.keyboard.press("Enter");
		await expect.poll(() => e2eState.userListQueries.at(-1)?.searchValue).toBe("bulk-delete@example.test");
		const deleteRow = gridBodyRows(page).filter({ hasText: "bulk-delete@example.test" });
		await expect(gridBodyRows(page)).toHaveCount(1);
		const deleteCheckbox = deleteRow.getByRole("checkbox");
		await deleteCheckbox.focus();
		await expect(deleteCheckbox).toBeFocused();
		await page.keyboard.press("Space");
		await expect(deleteCheckbox).toHaveAttribute("aria-checked", "true");
		await openGridRowMenu(page, "bulk-delete@example.test");
		await expect(page.locator('[data-grid-popover]')).toBeVisible();
		await expect(page.getByRole("menuitem", { name: "Delete rows" })).toBeVisible();
		await page.getByRole("menuitem", { name: "Delete rows" }).click();
		await expect.poll(() => e2eState.users.some((user) => user.email === "bulk-delete@example.test")).toBe(false);
		await expect(gridBodyRows(page)).toHaveCount(0);
		await expect(page.getByText("0 users", { exact: true })).toBeVisible();
	});

	test("admin scrape paste, import, image backfill, and purge produce fixture data changes", async ({ page }) => {
		await addSessionCookie(page, "admin");
		await page.goto("/admin/scrape");
		const paste = page.getByPlaceholder("Paste any text containing URLs. Each URL is extracted and queued.");
		await waitForReactHandler(page, paste);
		await paste.fill("Try https://example.test/import-one and https://example.test/import-two, then repeat https://example.test/import-one");
		await expect(page.getByText("2 URLs detected", { exact: true })).toBeVisible();
		await page.getByRole("button", { name: "Queue 2 URLs" }).click();
		await expect(page.getByText("Done. 2 new entries extracted.")).toBeVisible({ timeout: 12_000 });
		await expect.poll(() => e2eState.rawSources.filter((source) => source.kind === "text-paste" && source.processed)).toHaveLength(2);
		await expect.poll(() => e2eState.entries.filter((entry) => entry.tagline === "Imported from text-paste")).toHaveLength(2);

		await page.getByRole("button", { name: "Import", exact: true }).first().click();
		await expect(page.getByText("Done. 1 imported", { exact: true })).toBeVisible();
		await expect.poll(() => e2eState.entries.filter((entry) => entry.tagline === "Imported from github")).toHaveLength(1);

		await page.getByRole("button", { name: "Backfill", exact: true }).click();
		await expect(page.getByText(/checked ·\s+\d+ updated/)).toBeVisible();
		await expect(e2eState.entries.filter((entry) => !entry.ogImage)).toHaveLength(0);

		await page.getByRole("button", { name: "Purge all", exact: true }).click();
		const purgeDialog = page.getByRole("alertdialog", { name: "Purge ALL raw sources?" });
		await purgeDialog.getByRole("button", { name: "Purge", exact: true }).click();
		await expect.poll(() => e2eState.rawSources).toHaveLength(0);
	});
}
