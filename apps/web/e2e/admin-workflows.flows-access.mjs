// Admin access, admin events, publisher claims and organization setup flows.

import assert from "node:assert/strict";
import { resolve } from "node:path";
import { stderr } from "node:process";
import {
	LOGIN_URL,
	PUBLISHER_CARD_NAME,
	repositoryRoot,
} from "./admin-workflows.constants.mjs";
import {
	flow,
	pageErrors,
	pageForRole,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import {
	dismissToastNotifications,
	openAdminEvents,
	waitForMockState,
} from "./admin-workflows.page-helpers.mjs";
import {
	seedClaim,
	seedEvent,
	seedRejectClaim,
} from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export function registerAccessFlows() {
	flow("redirects guests and hides controls from editors", async () => {
		const adminRoutes = [
			"/admin",
			"/admin/events",
			"/admin/entries",
			"/admin/news",
			"/admin/scrape",
			"/admin/brand-claims",
			"/admin/brands",
			"/admin/sponsorships",
			"/admin/requests",
			"/admin/users",
		];
		const guestPage = await pageForRole(undefined);
		for (const route of adminRoutes) {
			await guestPage.goto(`${webUrl}${route}`, {
				waitUntil: "domcontentloaded",
			});
			await guestPage.waitForURL(LOGIN_URL);
			assert.equal(
				new URL(guestPage.url()).pathname,
				"/login",
				`Guest access to ${route} must land on the sign-in page`
			);
		}

		const editorPage = await pageForRole("editor");
		for (const route of adminRoutes) {
			await editorPage.goto(`${webUrl}${route}`, {
				waitUntil: "domcontentloaded",
			});
			await editorPage
				.getByText("Admin access required", { exact: true })
				.waitFor();
			await editorPage
				.getByRole("link", { name: "Sign in", exact: true })
				.waitFor();
			assert.equal(
				await editorPage.getByRole("grid", { name: "Data grid" }).count(),
				0,
				`Editors must not see admin controls at ${route}`
			);
		}
	});

	flow(
		"creates, edits, cancels, and restores an event from the admin page",
		async () => {
			const page = await pageForRole("admin");
			await openAdminEvents(page);
			await page.getByRole("heading", { name: "Challenges" }).waitFor();
			await page.getByText(seedEvent.title).waitFor();

			await page.getByRole("button", { name: "New challenge" }).click();
			const cancelDialog = page.getByRole("dialog", {
				name: "Create a challenge or event",
			});
			try {
				await cancelDialog.waitFor({ state: "visible", timeout: 5000 });
			} catch (error) {
				const bodyText = await page.locator("body").innerText();
				stderr.write(
					`[web-e2e] editor missing; errors=${pageErrors.get(page).join(" | ")}; body=${bodyText.slice(0, 1200)}\n`
				);
				throw error;
			}
			await cancelDialog.getByLabel("Title").fill("Cancelled event draft");
			await cancelDialog.getByRole("button", { name: "Cancel" }).click();
			await cancelDialog.waitFor({ state: "hidden" });
			assert.equal(state.events.length, 1);

			await page.getByRole("button", { name: "New challenge" }).click();
			const createDialog = page.getByRole("dialog", {
				name: "Create a challenge or event",
			});
			await createDialog.getByLabel("Title").fill("Regression proof hackathon");
			await createDialog.getByLabel("Type").selectOption("hackathon");
			await createDialog
				.getByLabel("Description")
				.fill("Test a complete admin workflow.");
			await createDialog.getByLabel("Starts").fill("2030-08-10T10:00");
			await createDialog.getByLabel("Ends").fill("2030-08-10T18:00");
			await createDialog.getByLabel("Format").selectOption("online");
			await createDialog
				.getByLabel("Topics (comma-separated)")
				.fill("ai, tests, ai");
			await createDialog.getByRole("button", { name: "Publish event" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await page.getByText("Regression proof hackathon").waitFor();

			const created = state.events.find(
				(event) => event.title === "Regression proof hackathon"
			);
			assert.deepEqual(created?.tags, ["ai", "tests", "ai"]);
			assert.equal(created?.status, "published");

			await page.getByRole("button", { name: "Edit" }).last().click();
			const editDialog = page.getByRole("dialog", { name: "Edit event" });
			await editDialog.getByLabel("Title").fill("Renamed regression hackathon");
			await editDialog.getByRole("button", { name: "Save changes" }).click();
			await editDialog.waitFor({ state: "hidden" });
			await page.getByText("Renamed regression hackathon").waitFor();

			const updatedRow = page
				.getByText("Renamed regression hackathon")
				.locator("xpath=../../..");
			await updatedRow.getByRole("button", { name: "Cancel" }).click();
			await updatedRow.getByRole("button", { name: "Restore" }).waitFor();
			await updatedRow.getByRole("button", { name: "Restore" }).click();
			await updatedRow
				.getByRole("button", { name: "Restore" })
				.waitFor({ state: "hidden" });

			const finalEvent = state.events.find(
				(event) => event.title === "Renamed regression hackathon"
			);
			assert.equal(finalEvent?.status, "published");
			assert.equal(finalEvent?.type, "hackathon");
			await dismissToastNotifications(page);
			await page.screenshot({
				fullPage: true,
				path: resolve(
					repositoryRoot,
					"verification/admin-events-regression-proof.png"
				),
			});
		}
	);

	flow(
		"approves a pending publisher claim from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brand-claims`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedClaim.brandName).waitFor();
			await page.getByText(seedClaim.brandName).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Approve" }).click();
			try {
				await page.getByText("approved", { exact: true }).waitFor();
			} catch (error) {
				stderr.write(
					`[web-e2e] claim status=${state.claims[0]?.status}; api=${state.apiCalls.join(", ")}; pageErrors=${pageErrors.get(page).join(" | ")}\n`
				);
				throw error;
			}
			await waitForMockState(
				"the publisher claim approval to persist",
				() => state.claims[0]?.status === "approved"
			);
			assert.equal(state.claims[0]?.status, "approved");
		}
	);

	flow(
		"rejects a pending publisher claim from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brand-claims`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedRejectClaim.brandName).waitFor();
			await page
				.getByText(seedRejectClaim.brandName)
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Reject" }).click();
			await waitForMockState(
				"the publisher claim rejection to persist",
				() =>
					state.claims.find((claim) => claim._id === seedRejectClaim._id)
						?.status === "rejected"
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/brand-claims/claim-2/reject"),
				true
			);
		}
	);

	flow("submits a publisher claim for the selected organization", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/publishers`, {
			waitUntil: "domcontentloaded",
		});
		await page.waitForLoadState("networkidle");
		await page.getByRole("heading", { name: "Publishers" }).waitFor();
		await page.getByRole("link", { name: PUBLISHER_CARD_NAME }).first().click();
		await page.waitForURL(`${webUrl}/publishers/example-publisher`);
		await page.getByRole("heading", { name: "Example Publisher" }).waitFor();
		await page.getByRole("link", { name: "Claim this publisher" }).click();
		await page.waitForURL(`${webUrl}/publishers/example-publisher/claim`);
		await page
			.getByRole("heading", { name: "Claim Example Publisher" })
			.waitFor();
		await page.getByLabel("Organization").selectOption("organization-1");
		await page
			.getByLabel("Note (optional)")
			.fill("Our team maintains the Example Publisher tools.");
		await page.getByRole("button", { name: "Submit claim request" }).click();
		await waitForMockState("the publisher claim to persist", () =>
			state.claims.some(
				(claim) =>
					claim.brandSlug === "example-publisher" &&
					claim.orgId === "organization-1" &&
					claim.note === "Our team maintains the Example Publisher tools."
			)
		);
		const claim = state.claims.find(
			(item) =>
				item.brandSlug === "example-publisher" &&
				item.note === "Our team maintains the Example Publisher tools."
		);
		assert.equal(
			claim?.note,
			"Our team maintains the Example Publisher tools."
		);
		assert.equal(claim?.status, "pending");
		assert.equal(
			state.apiCalls.includes("POST /api/brands/example-publisher/claim"),
			true
		);
		await page.waitForURL(`${webUrl}/publishers/example-publisher`);
		await page.getByRole("heading", { name: "Example Publisher" }).waitFor();
	});

	flow(
		"creates an organization from the publisher claim setup path",
		async () => {
			state.organizations = [];
			state.activeOrganizationId = null;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/publishers/example-publisher/claim`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { name: "Claim Example Publisher" })
				.waitFor();
			await page.getByRole("link", { name: "Create one first." }).click();
			await page.waitForURL(`${webUrl}/settings/organizations`);
			await page
				.getByRole("heading", { name: "Organizations", exact: true })
				.waitFor();
			await page.getByText("No organizations yet", { exact: true }).waitFor();

			const organizationMenu = page.getByTestId("organization-index-switcher");
			await organizationMenu.getByRole("button").click();
			await page.getByRole("menuitem", { name: "Create Organization" }).click();
			const createDialog = page.getByRole("dialog", {
				name: "Create Organization",
			});
			await createDialog.getByLabel("Name").fill("Regression Organization");
			await page.getByText("Slug: regression-organization").waitFor();
			await createDialog.getByRole("button", { name: "Create" }).click();
			await waitForMockState("the organization to persist", () =>
				state.organizations.some(
					(organization) => organization.slug === "regression-organization"
				)
			);
			await createDialog.waitFor({ state: "hidden" });
			const organizationsList = page.getByRole("region", {
				name: "Your organizations",
			});
			await page.getByRole("link", { name: "Manage", exact: true }).waitFor();
			await organizationsList
				.getByText("Regression Organization", { exact: true })
				.waitFor();

			await page.getByRole("link", { name: "Manage", exact: true }).click();
			await page.waitForURL(`${webUrl}/org/regression-organization`);
			await page
				.getByRole("heading", { name: "Regression Organization" })
				.waitFor();
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/create"),
				true
			);
		}
	);
}
