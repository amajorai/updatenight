"use server";

import type {
	ToolRequestDraft,
	ToolRequestMatch,
} from "@updatenight/types/tool-request";
import type { ToolRequestRow } from "@updatenight/ui/components/admin/requests/requests-columns";
import { ApiError, apiErrorText } from "@/src/lib/api-error";
import {
	type ActionResult,
	errorMessage,
	runAction,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

const QUEUE = "/api/tool-requests/admin";

/** The API's own words for a refused write, else the usual message. */
function queueError(error: unknown, fallback: string): string {
	return apiErrorText(error) ?? errorMessage(error, fallback);
}

export async function fetchToolRequestsAction(): Promise<ToolRequestRow[]> {
	return await serverFetch<ToolRequestRow[]>(QUEUE);
}

export async function markToolRequestReviewedAction(id: string): Promise<void> {
	await serverFetch(`${QUEUE}/${id}/reviewed`, {
		method: "POST",
	});
}

export async function bulkMarkReviewedAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk update failed", () =>
		sendJson(`${QUEUE}/bulk-reviewed`, "POST", { ids })
	);
}

export async function bulkDeleteRequestsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk delete failed", () =>
		sendJson(`${QUEUE}/bulk-delete`, "POST", { ids })
	);
}

export type ApproveToolRequestResult = ActionResult & {
	/** The listed entry the draft repeats, when the API refused for that. */
	duplicate?: ToolRequestMatch;
	entry?: ToolRequestMatch;
};

/** Puts the request's entry live. A listed look-alike stops it unless `force`. */
export async function approveToolRequestAction(
	id: string,
	input: { draft: ToolRequestDraft; force?: boolean }
): Promise<ApproveToolRequestResult> {
	try {
		const answer = await sendJson<{ entry: ToolRequestMatch }>(
			`${QUEUE}/${id}/approve`,
			"POST",
			input
		);
		return { ok: true, entry: answer.entry };
	} catch (error) {
		const listed =
			error instanceof ApiError && error.status === 409
				? (error.body as { entry?: ToolRequestMatch } | undefined)?.entry
				: undefined;
		return {
			ok: false,
			error: queueError(error, "Approving failed."),
			...(listed ? { duplicate: listed } : {}),
		};
	}
}

export async function rejectToolRequestAction(
	id: string,
	reason: string
): Promise<ActionResult> {
	return await runAction(
		"Rejecting failed.",
		() => sendJson(`${QUEUE}/${id}/reject`, "POST", { reason }),
		queueError
	);
}

export async function reopenToolRequestAction(
	id: string
): Promise<ActionResult> {
	return await runAction(
		"Reopening failed.",
		() => serverFetch(`${QUEUE}/${id}/reopen`, { method: "POST" }),
		queueError
	);
}

export async function saveToolRequestDraftAction(
	id: string,
	draft: ToolRequestDraft
): Promise<ActionResult> {
	return await runAction(
		"Saving failed.",
		() => sendJson(`${QUEUE}/${id}/draft`, "POST", draft),
		queueError
	);
}

/** Runs the AI check again and answers the request's new AI fields. */
export async function rerunToolRequestAiAction(
	id: string
): Promise<ActionResult & { request?: Partial<ToolRequestRow> }> {
	const result = await runActionWith(
		"The AI check could not start.",
		() =>
			serverFetch<{ request: Partial<ToolRequestRow> }>(
				`${QUEUE}/${id}/ai-review`,
				{ method: "POST" }
			),
		queueError
	);
	return result.ok
		? { ok: true, request: result.request }
		: { ok: false, error: result.error };
}
