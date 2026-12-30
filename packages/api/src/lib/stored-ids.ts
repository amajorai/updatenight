import { isObjectId } from "@updatenight/db/object-id";
import type { Document, Filter } from "mongodb";
import mongoose from "mongoose";

/**
 * Auth ids as both shapes they are stored in: the plain string (personal
 * workspaces) and the ObjectId better-auth writes for teams and members.
 */
export function storedIds(ids: readonly string[]): unknown[] {
	const out: unknown[] = [...ids];
	for (const id of ids) {
		if (isObjectId(id)) {
			out.push(new mongoose.Types.ObjectId(id));
		}
	}
	return out;
}

/** The filter of the teams with these ids, whichever shape they are in. */
export function teamsById(ids: readonly string[]): Filter<Document> {
	// `_id` may hold the string or the ObjectId, wider than the driver's type.
	const byStoredId: Document = { _id: { $in: storedIds(ids) } };
	return { $or: [{ id: { $in: [...ids] } }, byStoredId] };
}
