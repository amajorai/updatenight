import type { Document } from "mongodb";
import {
	accountId,
	heldAs,
	type RemovalDatabase,
	rowsOf,
} from "./account-removal.ts";

/** Collections with rows of a team, and the field that names it. */
const TEAM_ROWS = [
	["saves", "organizationId"],
	["jobs", "orgId"],
	["orgtools", "orgId"],
	["domainverifications", "orgId"],
	["invitation", "organizationId"],
] as const;

const textId = (value: unknown) => accountId(String(value ?? ""));

/**
 * The teams this person is the only member of. Any other member row counts,
 * so a team is never taken for empty by mistake.
 */
export async function soloTeamsOf(
	db: RemovalDatabase,
	userId: string
): Promise<string[]> {
	const id = accountId(userId);
	const members = db.collection("member");
	const mine = await members.find(rowsOf({ field: "userId" }, id)).toArray();
	const solo: string[] = [];
	for (const orgId of new Set(mine.map((row) => textId(row.organizationId)))) {
		const ofTeam: Document = { organizationId: heldAs(orgId) };
		const all = await members.find(ofTeam).toArray();
		if (all.every((row) => String(row.userId) === id)) {
			solo.push(orgId);
		}
	}
	return solo;
}

/**
 * Deletes one team with what only it had. The member rows go last: they are
 * how a second try finds a team whose removal stopped halfway.
 */
export async function removeTeam(
	db: RemovalDatabase,
	teamId: string
): Promise<void> {
	const team = heldAs(accountId(teamId));
	const ofTeam: Document = { organizationId: team };
	for (const [collection, field] of TEAM_ROWS) {
		const rows: Document = { [field]: team };
		await db.collection(collection).deleteMany(rows);
	}
	const groups = await db.collection("team").find(ofTeam).toArray();
	for (const group of groups) {
		const inGroup: Document = { teamId: heldAs(textId(group._id)) };
		await db.collection("teamMember").deleteMany(inGroup);
	}
	await db.collection("team").deleteMany(ofTeam);
	const itself: Document = { _id: team };
	await db.collection("organization").deleteMany(itself);
	await db.collection("member").deleteMany(ofTeam);
}
