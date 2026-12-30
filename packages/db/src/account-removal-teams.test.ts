import { describe, expect, it } from "bun:test";
import mongoose from "mongoose";
import {
	removeTeam,
	soloTeamsOf,
	teamsLeftWithoutOwner,
} from "./account-removal-teams.ts";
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

describe("the teams an account is the only owner of", () => {
	const signUpId = crypto.randomUUID();
	const [me, other] = [String(ME), String(OTHER)];

	/** The roles in one team, whose id is stored in one of both shapes. */
	function teamOf(roles: [unknown, string][], shape: "_id" | "id" = "_id") {
		const organizationId = shape === "_id" ? SHARED : signUpId;
		return memoryDatabase({
			member: roles.map(([userId, role]) => ({ organizationId, role, userId })),
			organization: [
				{ _id: SOLO, name: "Another team" },
				shape === "_id"
					? { _id: SHARED, name: "Night Shift" }
					: { _id: SHARED, id: signUpId, name: "Night Shift" },
			],
		}).db;
	}

	it("are named while others are in them, in both shapes of an id", async () => {
		const objectIds = teamOf([
			[ME, "owner"],
			[OTHER, "admin"],
		]);
		expect(await teamsLeftWithoutOwner(objectIds, me)).toEqual(["Night Shift"]);
		const text = teamOf(
			[
				[me, "admin,owner"],
				[other, "member"],
			],
			"id"
		);
		expect(await teamsLeftWithoutOwner(text, me)).toEqual(["Night Shift"]);
		expect(await teamsLeftWithoutOwner(text, other)).toEqual([]);
	});

	it("are none with another owner, or with nobody else", async () => {
		const twoOwners = teamOf([
			[ME, "owner"],
			[OTHER, "admin, owner"],
		]);
		expect(await teamsLeftWithoutOwner(twoOwners, me)).toEqual([]);
		const alone = teamOf([[ME, "owner"]]);
		expect(await teamsLeftWithoutOwner(alone, me)).toEqual([]);
	});

	it("are none when the team itself is gone", async () => {
		const { db } = memoryDatabase({
			member: [
				{ organizationId: SHARED, role: "owner", userId: ME },
				{ organizationId: SHARED, role: "member", userId: OTHER },
			],
		});
		expect(await teamsLeftWithoutOwner(db, me)).toEqual([]);
	});
});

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

	it("go when their id is in the id field", async () => {
		const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
		const { db, rows } = memoryDatabase({
			member: [
				{ organizationId: first, userId: String(ME) },
				{ organizationId: second, userId: String(OTHER) },
			],
			organization: [
				{ _id: SOLO, id: first, isPersonal: true },
				{ _id: SHARED, id: second, isPersonal: true },
			],
		});
		expect(await soloTeamsOf(db, String(ME))).toEqual([first]);
		await removeTeam(db, first);

		expect(rows.organization).toEqual([
			{ _id: SHARED, id: second, isPersonal: true },
		]);
		expect(rows.member).toEqual([
			{ organizationId: second, userId: String(OTHER) },
		]);
	});

	it("needs the id of a team", async () => {
		const { db, rows } = twoTeams();
		await expect(removeTeam(db, "")).rejects.toThrow();
		expect(rows.organization).toHaveLength(2);
	});
});
