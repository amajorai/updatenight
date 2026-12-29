import { isObjectId } from "@updatenight/db/object-id";
import type { Document, Filter } from "mongodb";
import { storedIds } from "./stored-ids.ts";

/** An id as the member rows may hold it: the text, or also the ObjectId. */
function heldAs(id: string): unknown {
	return isObjectId(id) ? { $in: storedIds([id]) } : id;
}

/**
 * Whether the person is a member (any role) of the given team. The rows are
 * in the `member` collection: better-auth writes a team's ids as ObjectIds,
 * the sign-up hook writes a personal workspace's as text, so both count.
 */
export async function assertOrgMember(
	userId: string,
	organizationId: string
): Promise<{ role: string } | null> {
	// Loaded on demand: admin and brand routes import this helper, and their
	// callers should not need the whole database package at module load.
	const { client } = await import("@updatenight/db");
	const filter: Filter<Document> = {
		organizationId: heldAs(organizationId),
		userId: heldAs(userId),
	};
	const member = await client.db().collection("member").findOne(filter);
	return member ? { role: member.role as string } : null;
}
