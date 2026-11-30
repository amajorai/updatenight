// Admin tool request, sponsorship and user flows.

import assert from "node:assert/strict";
import {
	flow,
	pageErrors,
	pageForRole,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import {
	answerConfirmDialog,
	selectAllDataRows,
	selectFirstDataRow,
	waitForMockState,
} from "./admin-workflows.page-helpers.mjs";
import {
	seedCancelSponsorship,
	seedOtherUser,
	seedSponsorship,
	seedToolRequest,
	seedUser,
} from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export function registerAdminOperationFlows() {
	flow("marks a tool request reviewed from its row context menu", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/requests`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Tool Requests" }).waitFor();
		await page.getByText(seedToolRequest.publisherName).waitFor();
		await page
			.getByText(seedToolRequest.publisherName)
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Mark reviewed" }).click();
		await waitForMockState(
			"the tool request review to persist",
			() => state.toolRequests[0]?.status === "reviewed"
		);
		const requestRow = page
			.getByRole("row")
			.filter({ hasText: seedToolRequest.publisherName });
		await requestRow.getByText("Reviewed", { exact: true }).waitFor();
		assert.equal(state.toolRequests[0]?.status, "reviewed");
		assert.equal(
			state.apiCalls.includes(
				"POST /api/tool-requests/admin/request-1/reviewed"
			),
			true
		);
	});

	flow("runs the request bulk review and delete controls", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/requests`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Tool Requests" }).waitFor();
		await page.getByText(seedToolRequest.publisherName).waitFor();
		const requestRow = page
			.getByRole("row")
			.filter({ hasText: seedToolRequest.publisherName });

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Mark Reviewed" }).click();
		await waitForMockState(
			"the selected request to be reviewed",
			() => state.toolRequests[0]?.status === "reviewed"
		);
		assert.equal(
			state.apiCalls.includes("POST /api/tool-requests/admin/bulk-reviewed"),
			true
		);

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Delete", exact: true }).click();
		await answerConfirmDialog(page, { accept: true });
		await waitForMockState(
			"the selected request to be deleted",
			() => state.toolRequests.length === 0
		);
		await requestRow.waitFor({ state: "hidden" });
		assert.equal(
			state.apiCalls.includes("POST /api/tool-requests/admin/bulk-delete"),
			true
		);
	});

	flow("approves a sponsorship from its row context menu", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedSponsorship.companyName).waitFor();
		await page
			.getByText(seedSponsorship.companyName)
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Approve" }).click();
		await waitForMockState(
			"the sponsorship approval request to persist",
			() => state.sponsorships[0]?.status === "active"
		);
		const sponsorshipRow = page
			.getByRole("row")
			.filter({ hasText: seedSponsorship.companyName });
		await sponsorshipRow.getByText("Active", { exact: true }).waitFor();
		assert.equal(state.sponsorships[0]?.status, "active");
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-approve"),
			true
		);
	});

	flow("cancels a sponsorship from its row context menu", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedCancelSponsorship.companyName).waitFor();
		await page
			.getByText(seedCancelSponsorship.companyName)
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Cancel" }).click();
		await waitForMockState(
			"the sponsorship cancellation to persist",
			() =>
				state.sponsorships.find(
					(item) => item._id === seedCancelSponsorship._id
				)?.status === "canceled"
		);
		const sponsorshipRow = page
			.getByRole("row")
			.filter({ hasText: seedCancelSponsorship.companyName });
		await sponsorshipRow.getByText("Canceled", { exact: true }).waitFor();
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-cancel"),
			true
		);
	});

	flow("bulk approves all selected sponsorships", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedSponsorship.companyName).waitFor();
		await page.getByText(seedCancelSponsorship.companyName).waitFor();

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		await page
			.locator("[data-grid-action-bar]")
			.getByRole("button", { name: "Approve", exact: true })
			.click();
		await waitForMockState("both sponsorship approvals to persist", () =>
			state.sponsorships.every((item) => item.status === "active")
		);
		for (const companyName of [
			seedSponsorship.companyName,
			seedCancelSponsorship.companyName,
		]) {
			await page
				.getByRole("row")
				.filter({ hasText: companyName })
				.getByText("Active", { exact: true })
				.waitFor();
		}
		assert.deepEqual([...state.lastPayload.ids].sort(), [
			"sponsorship-1",
			"sponsorship-2",
		]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-approve"),
			true
		);
	});

	flow("bulk cancels all selected sponsorships", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedSponsorship.companyName).waitFor();
		await page.getByText(seedCancelSponsorship.companyName).waitFor();

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		await page
			.locator("[data-grid-action-bar]")
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await waitForMockState("both sponsorship cancellations to persist", () =>
			state.sponsorships.every((item) => item.status === "canceled")
		);
		for (const companyName of [
			seedSponsorship.companyName,
			seedCancelSponsorship.companyName,
		]) {
			await page
				.getByRole("row")
				.filter({ hasText: companyName })
				.getByText("Canceled", { exact: true })
				.waitFor();
		}
		assert.deepEqual([...state.lastPayload.ids].sort(), [
			"sponsorship-1",
			"sponsorship-2",
		]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-cancel"),
			true
		);
	});

	flow("bulk unbans and deletes the selected users", async () => {
		state.users = [
			{ ...seedUser, banned: true, banReason: "Expired policy review" },
			{ ...seedOtherUser, banned: true, banReason: "Expired policy review" },
		];
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		await page.getByText(seedOtherUser.email).waitFor();

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		const actionBar = page.locator("[data-grid-action-bar]");
		await actionBar.getByRole("button", { name: "Unban", exact: true }).click();
		await waitForMockState("the selected users to be unbanned", () =>
			state.users.every((user) => user.banned === false)
		);
		for (const email of [seedUser.email, seedOtherUser.email]) {
			const row = page.getByRole("row").filter({ hasText: email });
			await row.getByText(email, { exact: true }).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Ban user" }).waitFor();
			await page
				.getByRole("menuitem", { name: "Unban" })
				.waitFor({ state: "hidden" });
			await page.keyboard.press("Escape");
		}
		assert.deepEqual([...state.lastPayload.ids].sort(), ["user-1", "user-2"]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/bulk-unban"),
			true
		);

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		await page
			.locator("[data-grid-action-bar]")
			.getByRole("button", { name: "Delete", exact: true })
			.click();
		await answerConfirmDialog(page, { accept: true, text: "Delete 2 users?" });
		await waitForMockState(
			"both selected users to be deleted",
			() => state.users.length === 0
		);
		await page.getByText(seedUser.email).waitFor({ state: "hidden" });
		await page.getByText(seedOtherUser.email).waitFor({ state: "hidden" });
		assert.deepEqual([...state.lastPayload.ids].sort(), ["user-1", "user-2"]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/bulk-delete"),
			true
		);
	});

	flow("revokes all sessions for a selected user", async () => {
		state.sessions = [
			{
				createdAt: "2030-01-01T00:00:00.000Z",
				expiresAt: "2030-02-01T00:00:00.000Z",
				id: "session-1",
				token: "session-token-1",
				userAgent: "Browser test",
			},
			{
				createdAt: "2030-01-02T00:00:00.000Z",
				expiresAt: "2030-02-02T00:00:00.000Z",
				id: "session-2",
				token: "session-token-2",
				userAgent: "Second browser",
			},
		];
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Revoke all sessions" }).click();
		await waitForMockState(
			"all selected user sessions to be revoked",
			() => state.sessions.length === 0
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/user-1/revoke-sessions"),
			true
		);
	});

	flow("filters the user table from the visible search control", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		const search = page.getByPlaceholder("Search by email…");
		await search.fill(seedUser.email);
		const searchButton = page.getByRole("button", { name: "Search users" });
		await searchButton.waitFor({ state: "visible" });
		await searchButton.dispatchEvent("click");
		await waitForMockState("the user search request to reach the API", () =>
			state.apiCalls.includes("GET /api/admin/users?q=builder%40example.test")
		);
		await page.getByText(seedUser.email).waitFor();
		await page.getByText(seedOtherUser.email).waitFor({ state: "hidden" });
	});

	flow("changes a user role and applies a timed ban", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Set role to admin" }).click();
		const userRow = page.getByRole("row").filter({ hasText: seedUser.email });
		try {
			await userRow.getByText("Admin", { exact: true }).waitFor();
		} catch (error) {
			throw new Error(
				`Role click failed. Page errors: ${pageErrors.get(page).join(" | ")}. User row: ${await userRow.innerText()}. ${error instanceof Error ? error.message : String(error)}`
			);
		}
		await waitForMockState(
			"the user role update to persist",
			() => state.users[0]?.role === "admin"
		);
		assert.equal(state.users[0]?.role, "admin");

		await page.getByText(seedUser.email).click({ button: "right" });
		await page.getByRole("menuitem", { name: "Ban user" }).click();
		const banDialog = page.getByRole("dialog", { name: "Ban user" });
		await banDialog.getByLabel("Reason (optional)").fill("Regression test");
		await banDialog.getByLabel("Expires in days (blank = permanent)").fill("7");
		await banDialog.getByRole("button", { name: "Ban user" }).click();
		await banDialog.waitFor({ state: "hidden" });
		await waitForMockState(
			"the timed ban to persist",
			() => state.users[0]?.banned === true
		);
		assert.equal(state.users[0]?.banned, true);
		assert.equal(state.users[0]?.reason, "Regression test");
		assert.equal(state.users[0]?.expiresInDays, 7);

		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Unban" }).click();
		await waitForMockState(
			"the user unban action to persist",
			() => state.users[0]?.banned === false
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/user-1/unban"),
			true
		);
	});

	flow("creates a user and revokes an active session", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();

		await page.getByRole("button", { name: "Create user" }).click();
		const createDialog = page.getByRole("dialog", { name: "Create user" });
		await createDialog
			.getByPlaceholder("Email")
			.fill("new-builder@example.test");
		await createDialog.getByPlaceholder("Full name").fill("New Builder");
		await createDialog.getByPlaceholder("Password").fill("test-password-123");
		await createDialog.locator("select").selectOption("editor");
		await createDialog
			.getByRole("button", { name: "Create", exact: true })
			.click();
		await createDialog.waitFor({ state: "hidden" });
		await waitForMockState("the new user to be created", () =>
			state.users.some((user) => user.email === "new-builder@example.test")
		);
		await page.getByText("new-builder@example.test").waitFor();
		assert.equal(
			state.users.find((user) => user.email === "new-builder@example.test")
				?.role,
			"editor"
		);

		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "View sessions" }).click();
		const sessionsDialog = page.getByRole("dialog", { name: "Sessions" });
		await sessionsDialog.getByText("Browser test").waitFor();
		await sessionsDialog.getByRole("button", { name: "Revoke" }).click();
		await sessionsDialog.getByText("No active sessions.").waitFor();
		assert.equal(state.sessions.length, 0);
		assert.equal(
			state.apiCalls.includes(
				"DELETE /api/admin/users/_/sessions/session-token-1"
			),
			true
		);
		await sessionsDialog.getByRole("button", { name: "Close" }).first().click();
		await sessionsDialog.waitFor({ state: "hidden" });

		await page
			.getByText("new-builder@example.test", { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Delete user" }).click();
		const deleteDialog = page.getByRole("dialog", { name: "Delete user" });
		await deleteDialog
			.getByRole("button", { name: "Delete", exact: true })
			.click();
		await waitForMockState(
			"the created user deletion to persist",
			() =>
				!state.users.some((user) => user.email === "new-builder@example.test")
		);
		assert.equal(
			state.apiCalls.includes("DELETE /api/admin/users/user-3"),
			true
		);
	});

	flow("impersonates a user and returns to the admin session", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Impersonate" }).click();
		await waitForMockState(
			"the impersonation request to reach the auth API",
			() => state.impersonatedBy === "e2e-admin-user"
		);
		await page.getByText("Impersonating a user").waitFor();
		assert.equal(
			state.apiCalls.includes("POST /api/auth/admin/impersonate-user"),
			true
		);

		await page.getByRole("button", { name: "Stop impersonating" }).click();
		await waitForMockState(
			"the stop-impersonating request to reach the auth API",
			() => state.impersonatedBy === undefined
		);
		await page.getByText("Impersonating a user").waitFor({ state: "hidden" });
		assert.equal(
			state.apiCalls.includes("POST /api/auth/admin/stop-impersonating"),
			true
		);
	});
}
