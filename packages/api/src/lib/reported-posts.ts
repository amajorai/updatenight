import { isObjectId } from "@updatenight/db/object-id";
import mongoose from "mongoose";

/**
 * The ids of the posts a signed-in person reported, so the feeds stop
 * showing them to that person. None for a visitor. The lookup is a nicety:
 * when it fails, the feed is served as it was.
 */
export async function reportedPostIds(
	userId: string | null | undefined
): Promise<string[]> {
	if (!userId) {
		return [];
	}
	try {
		const { Report } = await import("@updatenight/db");
		const ids = (await Report.distinct("targetId", {
			reporterId: userId,
			// "reply" reports predate replies as posts and name the reply's id.
			targetType: { $in: ["post", "reply"] },
		})) as unknown[];
		return ids.filter(
			(id): id is string => typeof id === "string" && isObjectId(id)
		);
	} catch {
		return [];
	}
}

/** A post filter that leaves out `ids`; empty when there are none. */
export function notReported(ids: string[]): {
	_id?: { $nin: mongoose.Types.ObjectId[] };
} {
	if (ids.length === 0) {
		return {};
	}
	return {
		_id: { $nin: ids.map((id) => new mongoose.Types.ObjectId(id)) },
	};
}
