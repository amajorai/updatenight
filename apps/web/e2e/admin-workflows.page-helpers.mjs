// Page helpers shared by the admin workflow flows.

import assert from "node:assert/strict";
import { stderr } from "node:process";
import { SORT_MENU_NAME } from "./admin-workflows.constants.mjs";
import { nextOutput, pageErrors, webUrl } from "./admin-workflows.fixture.mjs";
import { state } from "./admin-workflows.state.mjs";

export async function openAdminEvents(page) {
	try {
		await page.goto(`${webUrl}/admin/events`, {
			timeout: 30_000,
			waitUntil: "load",
		});
		await page.waitForLoadState("networkidle", { timeout: 15_000 });
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		stderr.write(
			`[web-e2e] admin navigation failed. API requests: ${state.apiCalls.join(", ")}. Next output: ${nextOutput}\n`
		);
		throw new Error(
			`Admin route did not load: ${detail}. Mock API requests: ${state.apiCalls.join(", ")}. Next output: ${nextOutput}`
		);
	}
}

export async function waitForText(page, text) {
	try {
		await page.getByText(text).waitFor({ timeout: 5000 });
	} catch (error) {
		const bodyText = await page.locator("body").innerText();
		stderr.write(
			`[web-e2e] missing text ${text}; url=${page.url()}; errors=${pageErrors.get(page).join(" | ")}; body=${bodyText.slice(0, 1500)}; api=${state.apiCalls.join(", ")}\n`
		);
		throw error;
	}
}

export async function dismissToastNotifications(page) {
	const notifications = page.locator("[data-sonner-toast]");
	while ((await notifications.count()) > 0) {
		const notification = notifications.first();
		const bounds = await notification.boundingBox();
		if (!bounds) {
			return;
		}
		const centerX = bounds.x + bounds.width / 2;
		const centerY = bounds.y + bounds.height / 2;
		await page.mouse.move(centerX, centerY);
		await page.mouse.down();
		await page.mouse.move(centerX, centerY + 120, { steps: 5 });
		await page.mouse.up();
		await notification.waitFor({ state: "detached" });
	}
}

/**
 * Answers the AlertDialog of useConfirm (packages/ui/src/components/confirm-dialog.tsx).
 * Call it after the click that opens the dialog. The confirming action is the
 * last footer button, Cancel the first.
 */
export async function answerConfirmDialog(page, { accept, text }) {
	const dialog = page.getByRole("alertdialog");
	await dialog.waitFor();
	if (text !== undefined) {
		assert.equal((await dialog.innerText()).includes(text), true);
	}
	const buttons = dialog.locator("[data-slot='alert-dialog-footer'] button");
	await (accept ? buttons.last() : buttons.first()).click();
	await dialog.waitFor({ state: "hidden" });
}

export async function waitForMockState(description, predicate) {
	const deadline = Date.now() + 5000;
	while (!predicate()) {
		if (Date.now() >= deadline) {
			throw new Error(
				`Timed out waiting for ${description}. API calls: ${state.apiCalls.join(", ")}. State: ${JSON.stringify({ brands: state.brands, lastPayload: state.lastPayload, news: state.news, sponsorships: state.sponsorships, users: state.users })}`
			);
		}
		await new Promise((resolveDelay) => setTimeout(resolveDelay, 20));
	}
}

// Opens the context menu of the grid row that shows `text` and chooses the
// menu item `action`. exactText and exactAction match the names exactly.
export async function chooseRowAction(
	page,
	text,
	action,
	{ exactText = false, exactAction = false } = {}
) {
	await page.getByText(text, { exact: exactText }).click({ button: "right" });
	await page
		.getByRole("menuitem", { name: action, exact: exactAction })
		.click();
}

export async function selectFirstDataRow(page) {
	const checkbox = page
		.getByRole("checkbox", {
			name: "Select row",
			exact: true,
		})
		.first();
	await checkbox.locator("xpath=../label").click();
}

export async function selectAllDataRows(page) {
	const checkbox = page.getByRole("checkbox", {
		name: "Select all",
		exact: true,
	});
	await checkbox.locator("xpath=../label").click();
}

// Submits a listing search form (or the element around a search field) with
// its Search button.
export async function submitSearch(form) {
	await form.getByRole("button", { name: "Search", exact: true }).click();
}

export async function exerciseAdminGridSettings(page, config) {
	await page.goto(`${webUrl}${config.path}`, { waitUntil: "domcontentloaded" });
	const grid = page.getByRole("grid", { name: "Data grid" });
	await grid.waitFor();
	await grid
		.getByRole("row")
		.nth(1)
		.getByText(config.initialFirst, {
			exact: true,
		})
		.waitFor();

	const sortMenu = page.getByRole("button", { name: SORT_MENU_NAME });
	await sortMenu.click();
	await page.getByRole("button", { name: "Add sort" }).click();
	const sortDialog = page.getByRole("dialog", { name: "Sort by" });
	const sortField = sortDialog.locator('button[id$="-field-trigger"]').last();
	if ((await sortField.innerText()).trim() !== config.sortField) {
		await sortField.click();
		await page
			.getByRole("option", { name: config.sortField, exact: true })
			.dispatchEvent("click");
	}
	await grid
		.getByRole("row")
		.nth(1)
		.getByText(config.sortedFirst, { exact: true })
		.waitFor();
	await sortDialog.getByRole("button", { name: "Reset sorting" }).click();
	await grid
		.getByRole("row")
		.nth(1)
		.getByText(config.initialFirst, { exact: true })
		.waitFor();
	await page.keyboard.press("Escape");

	const visibleCell = grid
		.getByRole("row")
		.filter({ hasText: config.filteredValue })
		.getByText(config.filteredValue, { exact: true });
	await visibleCell.waitFor();
	const columnsMenu = page.getByRole("combobox", { name: "Toggle columns" });
	await columnsMenu.click();
	await page.getByPlaceholder("Search columns...").waitFor();
	await page
		.getByRole("option", { name: config.columnName, exact: true })
		.dispatchEvent("click");
	await visibleCell.waitFor({ state: "hidden" });
	await columnsMenu.click();
	await page
		.getByRole("option", { name: config.columnName, exact: true })
		.dispatchEvent("click");
	await visibleCell.waitFor();

	await page.getByRole("button", { name: "Filter" }).click();
	await page.getByRole("button", { name: "Add filter" }).click();
	const filterDialog = page.getByRole("dialog", { name: "Filter by" });
	const filterField = filterDialog
		.locator('button[id$="-field-trigger"]')
		.last();
	if ((await filterField.innerText()).trim() !== config.filterField) {
		await filterField.click();
		await page
			.getByRole("option", { name: config.filterField, exact: true })
			.dispatchEvent("click");
	}
	await filterDialog.getByPlaceholder("Value").fill(config.filterValue);
	await grid.getByRole("row").filter({ hasText: config.filterValue }).waitFor();
	await grid
		.getByRole("row")
		.filter({ hasText: config.filteredValue })
		.waitFor({ state: "hidden" });
	await filterDialog.getByRole("button", { name: "Reset filters" }).click();
	await grid
		.getByRole("row")
		.filter({ hasText: config.filteredValue })
		.waitFor();
}
