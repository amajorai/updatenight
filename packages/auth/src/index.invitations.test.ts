import { describe, expect, it, spyOn } from "bun:test";
import {
	configure,
	deleted,
	found,
	NOW,
	type Row,
	stubs,
	updated,
} from "./index.fixtures.ts";
import { MEMBER_LIMIT, mayInvite } from "./team-invitations.ts";

// Invitations to a publisher team: whose are good, and how many fit.
// The stubs are in index.fixtures.ts.

const hooks = () => configure().organization.organizationHooks;
const invitation = (role = "member") => ({
	id: "invitation-1",
	inviterId: "sender",
	organizationId: "team-1",
	role,
});
/** Members of a team in the order they joined, member-0 first. */
const team = (size: number): Row[] =>
	Array.from({ length: size }, (_, i) => ({
		_id: `member-${i}`,
		createdAt: new Date(NOW.getTime() + i),
		organizationId: "team-1",
	}));
const FULL = {
	body: { code: "ORGANIZATION_MEMBERSHIP_LIMIT_REACHED" },
	statusCode: 403,
};

describe("an invitation needs a sender who may still send it", () => {
	const accept = (role?: string) =>
		hooks().beforeAcceptInvitation({
			invitation: invitation(role),
			user: { id: "user-1", role: "user" },
		});

	it("works while the sender is an owner or admin of that team", async () => {
		for (const role of ["owner", "admin", "member, admin"]) {
			stubs.found.member = [{ role }];
			await accept();
		}
		expect(found.member?.[0]).toEqual({
			organizationId: "team-1",
			userId: "sender",
		});
	});

	it("is closed when the sender left, was removed or is a plain member", async () => {
		for (const rows of [[], [{ role: "member" }], [{}]]) {
			stubs.found.member = rows;
			await expect(accept()).rejects.toMatchObject({
				body: { code: "INVITATION_NOT_FOUND" },
				statusCode: 400,
			});
		}
	});

	it("makes nobody an owner in the name of an admin", async () => {
		stubs.found.member = [{ role: "admin" }];
		await expect(accept("owner")).rejects.toMatchObject({ statusCode: 400 });
		expect(mayInvite("owner", "owner")).toBe(true);
		expect(mayInvite("administrator")).toBe(false);
	});
});

describe("the open invitations of a former admin", () => {
	const former = (role: string) => ({
		member: { organizationId: "team-1", role, userId: "sender" },
	});
	const takenBack = [
		{
			filter: {
				inviterId: "sender",
				organizationId: "team-1",
				status: "pending",
			},
			update: { $set: { status: "canceled" } },
		},
	];

	it("are taken back when they are removed", async () => {
		await hooks().afterRemoveMember(former("admin"));
		expect(updated.invitation).toEqual(takenBack);
	});

	it("are taken back when they become a plain member, not when they still manage the team", async () => {
		for (const role of ["owner", "admin"]) {
			await hooks().afterUpdateMemberRole(former(role));
		}
		expect(updated.invitation).toBeUndefined();
		await hooks().afterUpdateMemberRole(former("member"));
		expect(updated.invitation).toEqual(takenBack);
	});

	it("do not fail the removal that is already done", async () => {
		const logged = spyOn(console, "error").mockImplementation(() => undefined);
		try {
			stubs.updateManyFails = true;
			await hooks().afterRemoveMember(former("admin"));
			expect(logged).toHaveBeenCalledTimes(1);
		} finally {
			logged.mockRestore();
		}
	});
});

describe("how many members fit in a team", () => {
	it("is the number better-auth checks", () => {
		expect(configure().organization.membershipLimit).toBe(MEMBER_LIMIT);
	});

	it("sends no invitation for a full team, and says why", async () => {
		const invite = () =>
			hooks().beforeCreateInvitation({ organization: { id: "team-1" } });
		stubs.found.member = team(MEMBER_LIMIT - 1);
		await invite();
		stubs.found.member = team(MEMBER_LIMIT);
		await expect(invite()).rejects.toMatchObject({
			body: {
				...FULL.body,
				message: expect.stringContaining("the most a team can have"),
			},
			statusCode: 403,
		});
	});

	it("takes out only who came last when two join at the same moment", async () => {
		const joined = (place: number) =>
			hooks().afterAcceptInvitation({
				invitation: invitation(),
				member: { id: `member-${place}` },
			});
		// The database answers in any order.
		stubs.found.member = team(MEMBER_LIMIT + 1).reverse();

		await joined(MEMBER_LIMIT - 1);
		expect(deleted.member).toBeUndefined();

		await expect(joined(MEMBER_LIMIT)).rejects.toMatchObject(FULL);
		expect(deleted.member).toEqual([{ _id: `member-${MEMBER_LIMIT}` }]);
		expect(updated.invitation).toEqual([
			{
				filter: { _id: "invitation-1", status: "accepted" },
				update: { $set: { status: "pending" } },
			},
		]);
	});
});
