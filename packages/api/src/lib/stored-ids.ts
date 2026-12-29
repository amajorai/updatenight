import { isObjectId } from "@updatenight/db/object-id";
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
