"use server";

import type { CommunityPost, StaffPostHistory } from "@updatenight/types";
import { isNotFoundError } from "@/src/lib/api-error";
import {
	type ActionResult,
	errorMessage,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

const pathOf = (postId: string) =>
	`/api/admin/posts/${encodeURIComponent(postId)}`;

/** Every version of a post, for moderators; null when nothing was kept. */
export async function readStaffHistoryAction(
	postId: string
): Promise<ActionResult & { history?: StaffPostHistory | null }> {
	try {
		const history = await serverFetch<StaffPostHistory>(
			`${pathOf(postId)}/history`
		);
		return { history, ok: true };
	} catch (error) {
		return isNotFoundError(error)
			? { history: null, ok: true }
			: {
					error: errorMessage(error, "Could not load the history."),
					ok: false,
				};
	}
}

/** Changes the words of somebody's post, as a moderator. */
export async function moderatePostAction(
	postId: string,
	words: { body: string; tags: string[] }
): Promise<ActionResult & { post?: CommunityPost }> {
	return await runActionWith("Could not save the changes.", () =>
		sendJson<{ post: CommunityPost }>(pathOf(postId), "PATCH", words)
	);
}

/** Takes an earlier version out of the public history, or puts it back. */
export async function setVersionRemovedAction(
	postId: string,
	version: number,
	removed: boolean
): Promise<ActionResult> {
	return await runActionWith("Could not change the history.", () =>
		sendJson<{ removed: boolean }>(
			`${pathOf(postId)}/history/${version}`,
			"PATCH",
			{ removed }
		)
	);
}
