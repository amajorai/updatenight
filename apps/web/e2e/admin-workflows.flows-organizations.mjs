// Organization management, member and private tool flows.

import assert from "node:assert/strict";
import { flow, pageForRole, webUrl } from "./admin-workflows.fixture.mjs";
import { waitForMockState } from "./admin-workflows.page-helpers.mjs";
import { seedOrganization } from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";
import { pickOption } from "./pick.mjs";

export function registerOrganizationFlows() {
	flow(
		"manages organization details, members, invitations, and deletion",
		async () => {
			state.organizations = [structuredClone(seedOrganization)];
			state.activeOrganizationId = seedOrganization.id;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/org/${seedOrganization.slug}`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { name: seedOrganization.name })
				.waitFor();

			await page
				.getByRole("button", { name: seedOrganization.name, exact: true })
				.click();
			const name = page.getByLabel("Publisher name", { exact: true });
			await name.fill("Regression Organization");
			await name.press("Enter");
			await page
				.getByRole("heading", { name: "Regression Organization" })
				.waitFor();
			assert.equal(state.organizations[0]?.name, "Regression Organization");
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/update"),
				true
			);

			await page
				.getByRole("button", { name: "Publisher logo actions" })
				.click();
			await page.getByRole("menuitem", { name: "Change logo" }).click();
			await page.locator('input[type="file"]').setInputFiles({
				buffer: Buffer.from("organization logo"),
				mimeType: "image/png",
				name: "organization-logo.png",
			});
			await waitForMockState(
				"the organization logo to upload",
				() => state.organizations[0]?.logo !== null
			);
			assert.equal(state.organizationLogoUploads.length, 1);
			await page
				.getByRole("button", { name: "Publisher logo actions" })
				.click();
			await page.getByRole("menuitem", { name: "Remove logo" }).click();
			await waitForMockState(
				"the organization logo to be removed",
				() => state.organizations[0]?.logo === null
			);
			assert.equal(
				state.apiCalls.includes(
					"DELETE /api/organizations/organization-1/logo"
				),
				true
			);

			await page.getByRole("tab", { name: "Members" }).click();
			await page.getByText("Members (2)", { exact: true }).waitFor();
			await page
				.getByRole("button", { name: "Actions for Member Builder" })
				.click();
			await page.getByRole("menuitem", { name: "Make admin" }).click();
			await waitForMockState(
				"the member promotion to persist",
				() =>
					state.organizations[0]?.members.find(
						(member) => member.id === "membership-member"
					)?.role === "admin"
			);
			await page.getByText("admin", { exact: true }).waitFor();
			await page
				.getByRole("button", { name: "Actions for Member Builder" })
				.click();
			await page.getByRole("menuitem", { name: "Make member" }).click();
			await waitForMockState(
				"the member role change to persist",
				() =>
					state.organizations[0]?.members.find(
						(member) => member.id === "membership-member"
					)?.role === "member"
			);
			await page
				.getByRole("button", { name: "Actions for Member Builder" })
				.click();
			await page.getByRole("menuitem", { name: "Remove member" }).click();
			await page.getByRole("button", { name: "Remove member" }).click();
			await waitForMockState(
				"the organization member removal to persist",
				() =>
					!state.organizations[0]?.members.some(
						(member) => member.id === "membership-member"
					)
			);
			await page.getByText("Member Builder", { exact: true }).waitFor({
				state: "hidden",
			});

			await page.getByRole("tab", { name: "Invitations" }).click();
			await pickOption(page.getByLabel("Invitation role"), "admin");
			await page
				.getByPlaceholder("Email address")
				.fill("new-invite@example.test");
			await page.getByRole("button", { name: "Invite" }).click();
			await waitForMockState("the organization invitation to persist", () =>
				state.organizations[0]?.invitations.some(
					(invitation) => invitation.email === "new-invite@example.test"
				)
			);
			const invitationRow = page
				.getByText("new-invite@example.test", { exact: true })
				.locator("xpath=../..");
			await invitationRow.getByText("admin", { exact: true }).waitFor();
			await invitationRow.getByRole("button", { name: "Cancel" }).click();
			await waitForMockState(
				"the organization invitation cancellation",
				() =>
					!state.organizations[0]?.invitations.some(
						(invitation) => invitation.email === "new-invite@example.test"
					)
			);
			await page
				.getByText("new-invite@example.test", { exact: true })
				.waitFor({ state: "hidden" });

			await page.getByRole("tab", { name: "General" }).click();
			await page.getByRole("button", { name: "Delete", exact: true }).click();
			const deleteDialog = page.getByRole("dialog", {
				name: "Delete publisher team",
			});
			const deleteButton = deleteDialog.getByRole("button", {
				name: "Delete publisher team",
			});
			assert.equal(await deleteButton.isDisabled(), true);
			await deleteDialog
				.getByPlaceholder("Regression Organization")
				.fill("Wrong name");
			assert.equal(await deleteButton.isDisabled(), true);
			await deleteDialog
				.getByPlaceholder("Regression Organization")
				.fill("Regression Organization");
			assert.equal(await deleteButton.isDisabled(), false);
			await deleteButton.click();
			await waitForMockState(
				"the organization deletion to persist",
				() => state.organizations.length === 0
			);
			await page.waitForURL(`${webUrl}/`);
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/delete"),
				true
			);
		}
	);

	flow(
		"limits organization management for members and lets them leave",
		async () => {
			const organization = structuredClone(seedOrganization);
			organization.members = [
				{
					id: "membership-owner",
					role: "owner",
					userId: "organization-owner",
					user: {
						email: "owner@example.test",
						id: "organization-owner",
						image: null,
						name: "Organization Owner",
					},
				},
				{
					id: "membership-current",
					role: "member",
					userId: "e2e-user",
					user: {
						email: "user@example.test",
						id: "e2e-user",
						image: null,
						name: "E2E User",
					},
				},
			];
			state.organizations = [organization];
			state.activeOrganizationId = organization.id;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/org/${organization.slug}`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByRole("heading", { name: organization.name }).waitFor();
			// Only an owner or an admin can change the name.
			await page.getByText("Publisher name", { exact: true }).waitFor();
			assert.equal(await page.getByTitle("Rename", { exact: true }).count(), 0);
			assert.equal(
				await page.getByText("Delete publisher team", { exact: true }).count(),
				0
			);

			await page.getByRole("tab", { name: "Members" }).click();
			await page.getByRole("button", { name: "Actions for E2E User" }).click();
			await page
				.getByRole("menuitem", { name: "Leave publisher team" })
				.waitFor();
			assert.equal(
				await page.getByRole("menuitem", { name: "Make admin" }).count(),
				0
			);
			await page
				.getByRole("menuitem", { name: "Leave publisher team" })
				.click();
			await page.getByRole("button", { name: "Leave team" }).click();
			await waitForMockState(
				"the current member to leave",
				() =>
					!state.organizations[0]?.members.some(
						(member) => member.userId === "e2e-user"
					)
			);
			await page.waitForURL(`${webUrl}/`);
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/leave"),
				true
			);
		}
	);

	flow(
		"adds, submits, and removes a private tool from the publisher dashboard",
		async () => {
			state.brands[0].orgId = "organization-1";
			state.organizationTools = [];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/publishers/example-publisher`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Private Tools" }).waitFor();

			const privateToolUrl = "https://private.example.test/tool";
			await page.getByLabel("Add a tool URL").fill(privateToolUrl);
			await page.getByRole("checkbox", { name: "We made this" }).check();
			await page.getByRole("button", { name: "Add", exact: true }).click();
			await waitForMockState(
				"the private tool to persist",
				() => state.organizationTools.length === 1
			);
			await page.getByText(privateToolUrl, { exact: true }).first().waitFor();
			assert.equal(state.organizationTools[0]?.ownedByOrg, true);

			page.once("dialog", async (dialog) => {
				assert.equal(
					dialog.message().includes("Submit this tool for public review?"),
					true
				);
				await dialog.accept();
			});
			await page.getByRole("button", { name: "Submit publicly" }).click();
			await waitForMockState(
				"public tool submission to persist",
				() => state.organizationTools[0]?.submittedPublicly === true
			);
			await page.getByText("Submitted for review", { exact: true }).waitFor();
			assert.equal(
				state.toolRequests.some((request) => request.url === privateToolUrl),
				true
			);

			page.once("dialog", async (dialog) => {
				assert.equal(
					dialog.message().includes("Remove this tool from your private list?"),
					true
				);
				await dialog.accept();
			});
			await page.getByRole("button", { name: "Remove", exact: true }).click();
			await waitForMockState(
				"the private tool removal to persist",
				() => state.organizationTools.length === 0
			);
			await page
				.getByText(privateToolUrl, { exact: true })
				.first()
				.waitFor({ state: "hidden" });
			assert.equal(
				state.apiCalls.includes("POST /api/organizations/organization-1/tools"),
				true
			);
		}
	);
}
