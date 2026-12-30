import type { PostHistory, StaffPostHistory } from "@updatenight/types";
import { apiGet } from "@/src/lib/api";
import { isNotFoundError } from "@/src/lib/api-error";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	moderatePostAction,
	readStaffHistoryAction,
	setVersionRemovedAction,
} from "./staff-actions";

// The API may ask for a second step before it does these.
export const staffActions = guardActions({
	moderatePostAction,
	readStaffHistoryAction,
	setVersionRemovedAction,
});

export type LoadedHistory =
	| { history: PostHistory; staff: false }
	| { history: StaffPostHistory; staff: true };

/** The history as the viewer may see it; null when there is none for them. */
export async function loadPostHistory(
	postId: string,
	staff: boolean
): Promise<LoadedHistory | null> {
	if (staff) {
		const answer = await staffActions.readStaffHistoryAction(postId);
		if (!answer.ok) {
			throw new Error(answer.error);
		}
		return answer.history ? { history: answer.history, staff: true } : null;
	}
	try {
		const history = await apiGet<PostHistory>(
			`/api/community/posts/${encodeURIComponent(postId)}/history`
		);
		return { history, staff: false };
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}
