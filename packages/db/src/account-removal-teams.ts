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

/** The stored role can be a list, such as "admin,owner". */
const ownsTeam = (row: Document) =>
	String(row.role ?? "")
		.split(",")
		.some((role) => role.trim() === "owner");

/** A team, by its id in either shape and in either field. */
function teamItself(teamId: string): Document {
	const team = heldAs(accountId(teamId));
	// The team made at sign-up has its id in `id`, and an `_id` of its own.
	return { $or: [{ _id: team }, { id: team }] };
}

/**
 * The names of the teams that would lose their only owner with this person
 * while others are still in them.
 */
export async function teamsLeftWithoutOwner(
	db: RemovalDatabase,
	userId: string
): Promise<string[]> {
	const id = accountId(userId);
	const members = db.collection("member");
	const mine = await members.find(rowsOf({ field: "userId" }, id)).toArray();
	const owned = mine.filter(ownsTeam).map((row) => textId(row.organizationId));
	const names: string[] = [];
	for (const orgId of new Set(owned)) {
		const ofTeam: Document = { organizationId: heldAs(orgId) };
		const all = await members.find(ofTeam).toArray();
		const others = all.filter((row) => String(row.userId) !== id);
		if (others.length === 0 || others.some(ownsTeam)) {
			continue;
		}
		const [team] = await db
			.collection("organization")
			.find(teamItself(orgId))
			.toArray();
		// Member rows of a team that is gone keep nobody.
		if (team) {
			names.push(String(team.name || team.slug || orgId));
		}
	}
	return names;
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
	await db.collection("organization").deleteMany(teamItself(teamId));
	await db.collection("member").deleteMany(ofTeam);
}
