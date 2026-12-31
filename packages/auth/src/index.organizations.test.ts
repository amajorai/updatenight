import { describe, expect, it, spyOn } from "bun:test";
import {
	adapterUpdate,
	configure,
	deleted,
	findSubscription,
	HOUR,
	NOW,
	organizationOptions,
	parseUserInput,
	type Row,
	sendOrganizationInvitation,
	stubs,
	toZodSchema,
	updated,
} from "./index.fixtures.ts";

// Organizations and account fields: who may create an organization, the
// fields no request may set, and the invitation email.
// The stubs are in index.fixtures.ts.

describe("who may create an organization", () => {
	const mayCreate = (user: Row) =>
		configure().organization.allowUserToCreateOrganization(user);

	// #277: the rule let only Team (no longer sold) and Lifetime plans
	// create one, so a free account got "You are not allowed to create a new
	// organization" from the Create publisher dialog.
	it("lets every signed-in account create one, whatever its plan", async () => {
		for (const role of ["user", "admin", "editor", undefined]) {
			expect(await mayCreate({ id: "user-1", role })).toBe(true);
		}
		for (const tier of ["free", "pro", "studio", "enterprise", ""]) {
			stubs.storedSubscription = { tier, status: "active" };
			expect(await mayCreate({ id: "user-1", role: "user" })).toBe(true);
		}
	});

	it("refuses a banned account", async () => {
		expect(await mayCreate({ id: "user-1", role: "user", banned: true })).toBe(
			false
		);
	});
});

describe("how many publishers an account may own", () => {
	const beforeCreate = (user: Row) =>
		configure().organization.organizationHooks.beforeCreateOrganization({
			organization: { name: "A Major", slug: "a-major" },
			user,
		});
	const refusal = async (user: Row) => {
		const error = await beforeCreate(user).then(
			() => null,
			(thrown: unknown) => thrown as { body?: Row; statusCode?: number }
		);
		if (!error) {
			throw new Error("the hook let the publisher through");
		}
		return error;
	};
	// The memberships the database answers: the personal organization, plus
	// `extra` publishers the account owns.
	const owns = (extra: number) => {
		stubs.found.member = [
			{ organizationId: "personal-org", role: "owner" },
			...Array.from({ length: extra }, (_, i) => ({
				organizationId: `publisher-${i}`,
				role: "owner",
			})),
		];
		stubs.found.organization = [{ id: "personal-org", isPersonal: true }];
	};
	const user = { id: "user-1", role: "user", personalOrgId: "personal-org" };

	it("lets a free account with only its personal organization create its first publisher", async () => {
		owns(0);
		await beforeCreate(user);
		expect(findSubscription).toHaveBeenCalledWith({ userId: "user-1" });
	});

	it("does not count the personal organization when the account has no personalOrgId", async () => {
		owns(0);
		await beforeCreate({ id: "user-1", role: "user" });
	});

	it("refuses a second publisher on the free plan with a plain message", async () => {
		owns(1);
		const error = await refusal(user);
		expect(error.statusCode).toBe(403);
		expect(error.body?.code).toBe("PUBLISHER_LIMIT_REACHED");
		expect(error.body?.message).toBe(
			"Your Free plan includes 1 publisher, and you already have it. Upgrade to Pro to run up to 5 publishers."
		);
	});

	it("gives Pro and Lifetime five publishers", async () => {
		for (const tier of ["pro", "lifetime"]) {
			stubs.storedSubscription = {
				tier,
				status: "active",
				currentPeriodEnd: new Date(NOW.getTime() + HOUR),
			};
			owns(4);
			await beforeCreate(user);
			owns(5);
			const error = await refusal(user);
			expect(error.body?.message).toContain("includes 5 publishers");
			expect(error.body?.message).toContain("Delete one you no longer use");
		}
	});

	it("counts an ended plan as free", async () => {
		stubs.storedSubscription = {
			tier: "pro",
			status: "active",
			currentPeriodEnd: new Date(NOW.getTime() - 1),
		};
		owns(1);
		expect((await refusal(user)).body?.message).toContain("Free plan");
	});

	it("sets no limit for admins and editors", async () => {
		owns(50);
		for (const role of ["admin", "editor"]) {
			await beforeCreate({ ...user, role });
		}
		expect(findSubscription).not.toHaveBeenCalled();
	});

	it("counts a publisher somebody is handed like one they create", async () => {
		const hooks = configure().organization.organizationHooks;
		const give = (from: string, newRole: string) =>
			hooks.beforeUpdateMemberRole({ member: { role: from }, newRole, user });
		const accept = (role: string) =>
			hooks.beforeAcceptInvitation({
				invitation: { inviterId: "user-2", organizationId: "team-1", role },
				user,
			});

		owns(1);
		await expect(give("member", "owner")).rejects.toMatchObject({
			body: {
				code: "PUBLISHER_LIMIT_REACHED",
				message: expect.stringContaining("This person already has"),
			},
			statusCode: 403,
		});
		await expect(accept("owner")).rejects.toMatchObject({ statusCode: 403 });
		// Every other role, and an owner who stays one, needs no room.
		await give("member", "admin");
		await give("owner", "admin,owner");
		await accept("member");

		owns(0);
		await give("admin", "owner");
		await accept("owner");
	});

	it("does not take a role it does not know for a staff role", async () => {
		owns(1);
		for (const role of ["owner", "ADMIN", "", undefined]) {
			expect((await refusal({ ...user, role })).statusCode).toBe(403);
		}
	});
});

describe("deleting a team", () => {
	const afterDelete = () =>
		configure().organization.organizationHooks.afterDeleteOrganization({
			organization: { id: "team-1", name: "A Major" },
			user: { id: "user-1" },
		});

	it("frees the publishers of that team and closes its open claims", async () => {
		await afterDelete();

		expect(updated).toEqual({
			brandclaims: [
				{
					filter: { orgId: "team-1", status: "pending" },
					update: { $set: { status: "rejected", updatedAt: NOW } },
				},
			],
			brands: [
				{
					filter: { orgId: "team-1" },
					update: {
						$set: { updatedAt: NOW, verified: false },
						$unset: { orgId: 1, verifiedBy: 1, verifiedDomain: 1 },
					},
				},
			],
		});
	});

	it("deletes the jobs, the library, the tools and the domains of that team", async () => {
		await afterDelete();

		for (const name of ["domainverifications", "jobs", "orgtools"]) {
			expect(deleted[name]).toEqual([{ orgId: "team-1" }]);
		}
		expect(deleted.saves).toEqual([{ organizationId: "team-1" }]);
	});

	it("does not fail the removal that is already done", async () => {
		const logged = spyOn(console, "error").mockImplementation(() => undefined);
		try {
			stubs.updateManyFails = true;
			await afterDelete();
			expect(logged).toHaveBeenCalledTimes(1);
			// The other step still runs.
			expect(deleted.jobs).toEqual([{ orgId: "team-1" }]);
		} finally {
			logged.mockRestore();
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

	it("hands the names to the invitation template as text", async () => {
		await invite({
			email: "member@example.com",
			inviter: { user: { name: '<img src=x onerror="alert(1)">' } },
			organization: { name: "<script>attack</script>" },
			role: "owner & editor",
			id: "invite-123",
		});

		// The template escapes them; its own test covers that.
		expect(sendOrganizationInvitation).toHaveBeenCalledTimes(1);
		expect(sendOrganizationInvitation.mock.calls[0]?.[0]).toEqual({
			email: "member@example.com",
			inviterName: '<img src=x onerror="alert(1)">',
			organizationName: "<script>attack</script>",
			role: "owner & editor",
			url: "https://app.updatenight.test/accept-invitation/invite-123",
		});
	});

	// account-mail.better-auth.test.ts shows the same in the real library.
	it("takes the invitation back when its email did not go out", async () => {
		const { organization } = configure();
		const invitation = { id: "invite-123" };
		const params = {
			email: "member@example.com",
			id: invitation.id,
			invitation,
			inviter: { user: { name: "Ada" } },
			organization: { name: "A Major" },
			role: "member",
		};
		const { afterCreateInvitation } = organization.organizationHooks;

		await organization.sendInvitationEmail(params);
		await afterCreateInvitation({ invitation });
		expect(adapterUpdate).not.toHaveBeenCalled();

		sendOrganizationInvitation.mockResolvedValueOnce({ status: "failed" });
		await organization.sendInvitationEmail(params);
		await expect(afterCreateInvitation({ invitation })).rejects.toThrow(
			"could not be sent"
		);
		expect(adapterUpdate).toHaveBeenCalledWith({
			model: "invitation",
			update: { status: "canceled" },
			where: [{ field: "id", value: "invite-123" }],
		});
	});
});
