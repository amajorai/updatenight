"use server";

import { apiErrorText } from "@/src/lib/api-error";
import {
	type ActionResult,
	fetchListOrEmpty,
	runAction,
	sendJson,
} from "@/src/lib/server-action";

/** A post that is up without the automatic check, as the API lists it. */
export interface UnreadPostRow {
	article: boolean;
	authorHandle: string;
	authorName: string;
	body: string;
	createdAt: string;
	/** The check does not try again unless the words change. */
	gaveUp: boolean;
	id: string;
}

export type UnreadAction = "hide" | "keep";

export async function fetchUnreadAction(): Promise<UnreadPostRow[]> {
	return await fetchListOrEmpty<UnreadPostRow>("/api/admin/post-check/unread");
}

export async function settleUnreadAction(
	id: string,
	action: UnreadAction
): Promise<ActionResult> {
	return await runAction(
		"Update failed.",
		() =>
			sendJson(`/api/admin/post-check/${encodeURIComponent(id)}`, "POST", {
				action,
			}),
		(error, fallback) => apiErrorText(error) ?? fallback
	);
}
