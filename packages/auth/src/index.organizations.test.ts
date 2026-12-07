import { describe, expect, it } from "bun:test";
import {
	configure,
	findSubscription,
	HOUR,
	NOW,
	organizationOptions,
	parseUserInput,
	type Row,
	sentEmail,
	stubs,
	toZodSchema,
} from "./index.fixtures.ts";

// Organizations and account fields: who may create an organization, the
// fields no request may set, and the invitation email.
// The stubs are in index.fixtures.ts.

describe("who may create an organization", () => {
	const mayCreate = (user: Row) =>
		configure().organization.allowUserToCreateOrganization(user);

	it("lets admins and editors create one without looking at their plan", async () => {
		expect(await mayCreate({ id: "user-1", role: "admin" })).toBe(true);
		expect(await mayCreate({ id: "user-1", role: "editor" })).toBe(true);
		expect(findSubscription).not.toHaveBeenCalled();
	});

	it("lets a user on a running Team or Lifetime plan create one", async () => {
		for (const tier of ["team", "lifetime"]) {
			stubs.storedSubscription = {
				tier,
				status: "active",
				currentPeriodEnd:
					tier === "team" ? new Date(NOW.getTime() + HOUR) : null,
			};

			expect(await mayCreate({ id: "user-1", role: "user" })).toBe(true);
		}
		expect(findSubscription).toHaveBeenCalledWith({ userId: "user-1" });
	});

	it("refuses every other plan and an account without a subscription", async () => {
		expect(await mayCreate({ id: "user-1", role: "user" })).toBe(false);

		for (const tier of ["free", "pro", "studio", "enterprise", ""]) {
			stubs.storedSubscription = { tier, status: "active" };

			expect(await mayCreate({ id: "user-1", role: "user" })).toBe(false);
		}
	});

	it("refuses a Team plan that has ended, was canceled or is not paid", async () => {
		for (const subscription of [
			{
				tier: "team",
				status: "active",
				currentPeriodEnd: new Date(NOW.getTime() - 1),
			},
			{ tier: "team", status: "active", currentPeriodEnd: NOW },
			{
				tier: "team",
				status: "active",
				expiresAt: new Date(NOW.getTime() - 1),
			},
			{ tier: "team", status: "canceled" },
			{ tier: "team", status: "past_due" },
			{ tier: "team", status: "expired" },
			{ tier: "team" },
		]) {
			stubs.storedSubscription = subscription;

			expect(await mayCreate({ id: "user-1", role: "user" })).toBe(false);
		}
	});

	it("does not take a role it does not know for a staff role", async () => {
		for (const role of ["owner", "ADMIN", "", undefined]) {
			expect(await mayCreate({ id: "user-1", role })).toBe(false);
		}
	});
});

describe("fields of an account that a request cannot set", () => {
	const userInput = (data: Row, action: "create" | "update"): Row =>
		parseUserInput(configure().auth as never, data, action);

	// personalOrgId names the organization whose quota a user spends. When a
	// user could write it, the user could point the account at somebody
	// else's organization.
	it("refuses personalOrgId and role in POST /update-user", () => {
		for (const field of ["personalOrgId", "role"]) {
			for (const value of ["someone-elses-org", "admin", { $ne: null }]) {
				expect(() => userInput({ [field]: value }, "update")).toThrow(
					`${field} is not allowed to be set`
				);
			}
		}
		expect(userInput({ personalOrgId: "" }, "update")).toEqual({});
	});

	// /organization/create and /organization/update build their body schema
	// with toZodSchema(..., isClientSide: true), which drops input false
	// fields, so an owner cannot reset the quota of the own organization.
	it("lets no organization request set the quota counters or isPersonal", () => {
		configure();
		const fields = (
			organizationOptions as unknown as {
				schema: { organization: { additionalFields: Row } };
			}
		).schema.organization.additionalFields;
		expect(Object.keys(fields)).toContain("searchWindowUsed");
		expect(
			Object.keys(
				toZodSchema({ fields: fields as never, isClientSide: true }).shape
			)
		).toEqual([]);
	});

	it("keeps the defaults at sign-up whatever the request sends", () => {
		expect(
			userInput({ personalOrgId: "someone-elses-org", role: "admin" }, "create")
		).toEqual({ personalOrgId: "", role: "user" });
	});
});

describe("organization invitation email", () => {
	const invite = (params: Row) =>
		configure().organization.sendInvitationEmail(params);

	it("escapes the inviter, the organization, the role and the link", async () => {
		await invite({
			email: "member@example.com",
			inviter: { user: { name: '<img src=x onerror="alert(1)">' } },
			organization: { name: "<script>attack</script>" },
			role: "owner & editor",
			invitationUrl: 'https://site.test/invite?q=" onclick="alert(1)',
		});

		expect(sentEmail?.to).toBe("member@example.com");
		expect(sentEmail?.html).not.toContain("<img");
		expect(sentEmail?.html).not.toContain("<script>");
		expect(sentEmail?.html).toContain("&lt;img");
		expect(sentEmail?.html).toContain("&lt;script&gt;attack&lt;/script&gt;");
		expect(sentEmail?.html).toContain("owner &amp; editor");
		expect(sentEmail?.html).toContain("q=&quot; onclick=&quot;alert(1)");
	});

	it("sends a plain invitation unchanged", async () => {
		await invite({
			email: "member@example.com",
			inviter: { user: { name: "Alice" } },
			organization: { name: "Workspace" },
			role: "member",
			invitationUrl: "https://site.test/invite/123",
		});

		expect(sentEmail?.html).toBe(
			'<p>Alice has invited you to join <strong>Workspace</strong> as member.</p><p><a href="https://site.test/invite/123">Accept invitation</a></p>'
		);
		expect(sentEmail?.subject).toBe(
			"Alice invited you to Workspace on Update Night"
		);
	});
});
