import { beforeEach, expect, mock, test } from "bun:test";
import mongoose from "mongoose";

const TEAM = "64b7f0c2a1b2c3d4e5f60718";
const USER = "64b7f0c2a1b2c3d4e5f60799";
const oid = (id: string) => new mongoose.Types.ObjectId(id);

let rows: Record<string, unknown>[] = [];

/** Compares as the database does: a string never equals an ObjectId. */
function equal(have: unknown, want: unknown): boolean {
	if (want && typeof want === "object" && "$in" in want) {
		return (want.$in as unknown[]).some((one) => equal(have, one));
	}
	return have instanceof mongoose.Types.ObjectId
		? want instanceof mongoose.Types.ObjectId && have.equals(want)
		: have === want;
}

mock.module("@updatenight/db", () => ({
	client: {
		db: () => ({
			collection: () => ({
				findOne: (filter: Record<string, unknown>) =>
					Promise.resolve(
						rows.find((row) =>
							Object.entries(filter).every(([key, want]) =>
								equal(row[key], want)
							)
						) ?? null
					),
			}),
		}),
	},
}));

const { assertOrgMember } = await import("./org-member.ts");

beforeEach(() => {
	rows = [
		{ organizationId: oid(TEAM), userId: oid(USER), role: "owner" },
		{ organizationId: "personal-1", userId: USER, role: "admin" },
	];
});

test("a member is found whichever way the ids are stored", async () => {
	expect(await assertOrgMember(USER, TEAM)).toEqual({ role: "owner" });
	expect(await assertOrgMember(USER, "personal-1")).toEqual({ role: "admin" });
	rows = [{ organizationId: TEAM, userId: USER, role: "member" }];
	expect(await assertOrgMember(USER, TEAM)).toEqual({ role: "member" });
});

test("nobody else is", async () => {
	expect(await assertOrgMember("64b7f0c2a1b2c3d4e5f60700", TEAM)).toBeNull();
	expect(await assertOrgMember("user-1", TEAM)).toBeNull();
	expect(await assertOrgMember(USER, "personal-2")).toBeNull();
});
