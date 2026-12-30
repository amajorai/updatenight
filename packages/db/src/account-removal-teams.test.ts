import { describe, expect, it } from "bun:test";
import mongoose from "mongoose";
import { removeTeam, soloTeamsOf } from "./account-removal-teams.ts";
import { memoryDatabase } from "./testing/memory-database.ts";

const objectId = (digit: string) =>
	new mongoose.Types.ObjectId(digit.repeat(24));
const [ME, OTHER] = [objectId("a"), objectId("b")];
const [SOLO, SHARED] = [objectId("1"), objectId("2")];
const [GROUP, SHARED_GROUP] = [objectId("3"), objectId("4")];

function twoTeams() {
	const both = (field: string) => [
		{ [field]: String(SOLO) },
		{ [field]: String(SHARED) },
	];
	return memoryDatabase({
		domainverifications: both("orgId"),
		invitation: [{ organizationId: SOLO }, { organizationId: SHARED }],
		jobs: both("orgId"),
		member: [
			{ organizationId: SOLO, userId: ME },
			{ organizationId: SHARED, userId: ME },
			{ organizationId: SHARED, userId: OTHER },
		],
		organization: [{ _id: SOLO }, { _id: SHARED }],
		orgtools: both("orgId"),
		saves: [...both("organizationId"), { organizationId: null }],
		team: [
			{ _id: GROUP, organizationId: SOLO },
			{ _id: SHARED_GROUP, organizationId: SHARED },
		],
		teamMember: [{ teamId: GROUP }, { teamId: SHARED_GROUP }],
	});
}

describe("the teams of an account that is deleted", () => {
	it("are only those nobody else is in", async () => {
		const { db } = twoTeams();
		expect(await soloTeamsOf(db, String(ME))).toEqual([String(SOLO)]);
		expect(await soloTeamsOf(db, String(OTHER))).toEqual([]);
		await expect(soloTeamsOf(db, "")).rejects.toThrow();
	});

	it("go with everything of the team, and other teams stay", async () => {
		const { db, rows } = twoTeams();
		await removeTeam(db, String(SOLO));

		expect(rows.organization).toEqual([{ _id: SHARED }]);
		expect(rows.member).toHaveLength(2);
		expect(rows.team).toEqual([{ _id: SHARED_GROUP, organizationId: SHARED }]);
		expect(rows.teamMember).toEqual([{ teamId: SHARED_GROUP }]);
		for (const name of ["domainverifications", "jobs", "orgtools"]) {
			expect(rows[name]).toEqual([{ orgId: String(SHARED) }]);
		}
		// Personal saves name no team.
		expect(rows.saves).toEqual([
			{ organizationId: String(SHARED) },
			{ organizationId: null },
		]);
	});

	it("are found again after a removal that stopped halfway", async () => {
		const { db, failOn, rows } = twoTeams();
		failOn("organization");
		await expect(removeTeam(db, String(SOLO))).rejects.toThrow();
		expect(await soloTeamsOf(db, String(ME))).toEqual([String(SOLO)]);

		failOn(null);
		await removeTeam(db, String(SOLO));
		expect(rows.organization).toEqual([{ _id: SHARED }]);
	});

	it("needs the id of a team", async () => {
		const { db, rows } = twoTeams();
		await expect(removeTeam(db, "")).rejects.toThrow();
		expect(rows.organization).toHaveLength(2);
	});
});
