import { beforeEach, describe, expect, it, mock } from "bun:test";
import { createHash } from "node:crypto";

// A small in-memory stand-in for the three collections getOrCreatePersonalOrg
// reads and writes: user, member and organization. It understands equality,
// $in, $set, $setOnInsert and upsert, which is all the function uses, and
// $ne, so that a stored value shaped like a query operator acts as MongoDB
// would act on it.
type Doc = Record<string, unknown>;
let collections: Record<string, Doc[]> = {};

function matches(document: Doc, filter: Doc): boolean {
	return Object.entries(filter).every(([key, wanted]) => {
		if (wanted && typeof wanted === "object" && "$in" in wanted) {
			return (wanted.$in as unknown[]).includes(document[key]);
		}
		if (wanted && typeof wanted === "object" && "$ne" in wanted) {
			return wanted.$ne === null
				? document[key] !== undefined && document[key] !== null
				: document[key] !== wanted.$ne;
		}
		return document[key] === wanted;
	});
}

function collection(name: string) {
	collections[name] ??= [];
	const rows = () => collections[name] as Doc[];
	return {
		findOne: (filter: Doc) =>
			Promise.resolve(rows().find((row) => matches(row, filter)) ?? null),
		find: (filter: Doc) => ({
			toArray: () =>
				Promise.resolve(rows().filter((row) => matches(row, filter))),
		}),
		updateOne: (
			filter: Doc,
			update: { $set?: Doc; $setOnInsert?: Doc },
			options?: { upsert?: boolean }
		) => {
			const row = rows().find((candidate) => matches(candidate, filter));
			if (row) {
				Object.assign(row, update.$set ?? {});
				return Promise.resolve({ modifiedCount: 1 });
			}
			if (options?.upsert) {
				rows().push({ ...filter, ...update.$setOnInsert, ...update.$set });
			}
			return Promise.resolve({ modifiedCount: 0 });
		},
	};
}

mock.module("@updatenight/db", () => ({
	client: { db: () => ({ collection }) },
	Subscription: { findOne: () => ({ lean: async () => null }) },
}));

const { getOrCreatePersonalOrg } = await import("./quota.ts");

const USER = "user-1";
const OWN_ORG = "own-personal-org";
const OTHER_ORG = "someone-elses-personal-org";
const createdOrgId = `personal-${createHash("sha256").update(USER).digest("hex")}`;

const storedOrgIdOf = (userId: string) =>
	collections.user?.find((row) => row._id === userId)?.personalOrgId;

// Another user and that user's personal organization, which nothing here may
// take or change.
function reset() {
	collections = {
		user: [],
		member: [{ userId: "user-2", organizationId: OTHER_ORG, role: "owner" }],
		organization: [{ id: OTHER_ORG, isPersonal: true, searchWindowUsed: 7 }],
	};
}

beforeEach(reset);

describe("the personal organization of a user", () => {
	it("is the stored one when the user is a member of it", async () => {
		collections.user?.push({ _id: USER, personalOrgId: OWN_ORG });
		collections.organization?.push({ id: OWN_ORG, isPersonal: true });
		collections.member?.push({
			userId: USER,
			organizationId: OWN_ORG,
			role: "owner",
		});

		expect(await getOrCreatePersonalOrg(USER, "Ada", "ada@example.com")).toBe(
			OWN_ORG
		);
		expect(collections.organization).toHaveLength(2);
	});

	// personalOrgId used to be writable through POST /api/auth/update-user, and
	// the stored id was trusted when an organization with it existed. A user
	// could so count searches and chats against somebody else's organization.
	it("is not an organization of somebody else that the stored id names", async () => {
		collections.user?.push({ _id: USER, personalOrgId: OTHER_ORG });

		const orgId = await getOrCreatePersonalOrg(USER, "Ada", "ada@example.com");

		expect(orgId).not.toBe(OTHER_ORG);
		expect(orgId).toBe(createdOrgId);
		// The user got an own organization and owns it, the other one is
		// untouched, and the stored id now names the user's own one.
		expect(
			collections.member?.filter((row) => row.userId === USER)
		).toMatchObject([{ organizationId: createdOrgId, role: "owner" }]);
		expect(
			collections.organization?.find((row) => row.id === OTHER_ORG)
		).toEqual({ id: OTHER_ORG, isPersonal: true, searchWindowUsed: 7 });
		expect(storedOrgIdOf(USER)).toBe(createdOrgId);
	});

	it("falls back to the personal organization the user is a member of", async () => {
		collections.user?.push({ _id: USER, personalOrgId: OTHER_ORG });
		collections.organization?.push({ id: OWN_ORG, isPersonal: true });
		collections.member?.push({
			userId: USER,
			organizationId: OWN_ORG,
			role: "owner",
		});

		expect(await getOrCreatePersonalOrg(USER, "Ada", "ada@example.com")).toBe(
			OWN_ORG
		);
		expect(storedOrgIdOf(USER)).toBe(OWN_ORG);
		expect(collections.organization).toHaveLength(2);
	});

	it("does not take a stored team organization for the personal one, even as a member", async () => {
		const team = "team-org";
		collections.user?.push({ _id: USER, personalOrgId: team });
		collections.organization?.push({ id: team, isPersonal: false });
		collections.member?.push({
			userId: USER,
			organizationId: team,
			role: "member",
		});

		expect(await getOrCreatePersonalOrg(USER, "Ada", "ada@example.com")).toBe(
			createdOrgId
		);
	});

	it("does not take a stored id whose organization is gone", async () => {
		collections.user?.push({ _id: USER, personalOrgId: "deleted-org" });
		collections.member?.push({
			userId: USER,
			organizationId: "deleted-org",
			role: "owner",
		});

		expect(await getOrCreatePersonalOrg(USER, "Ada", "ada@example.com")).toBe(
			createdOrgId
		);
	});

	// A value that is not text (before input false it could be sent as JSON)
	// must never reach a query: { $ne: null } would match any organization
	// and any membership of the user.
	it("ignores a stored id that is not text", async () => {
		for (const personalOrgId of [{ $ne: null }, [OTHER_ORG], 1, null, ""]) {
			reset();
			collections.user?.push({ _id: USER, personalOrgId });
			collections.member?.push({
				userId: USER,
				organizationId: "team-org",
				role: "member",
			});

			expect(await getOrCreatePersonalOrg(USER, "Ada", "ada@example.com")).toBe(
				createdOrgId
			);
			expect(
				collections.organization?.find((row) => row.id === OTHER_ORG)
			).toEqual({ id: OTHER_ORG, isPersonal: true, searchWindowUsed: 7 });
		}
	});

	it("creates one for a user without any", async () => {
		expect(await getOrCreatePersonalOrg(USER, null, "ada@example.com")).toBe(
			createdOrgId
		);
		expect(
			collections.organization?.find((row) => row.id === createdOrgId)
		).toMatchObject({ name: "ada", isPersonal: true });
	});
});
