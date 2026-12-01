"use client";

import type { AdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useAdminTask } from "@updatenight/ui/hooks/admin/use-admin-task";
import type { AdminActionResult } from "@updatenight/ui/lib/admin/action-result";

/**
 * How an app's AI process call works: "background" starts the run and
 * answers at once (rows show it running and are refetched later), "inline"
 * answers once the run is done.
 */
export type AiProcessingMode = "background" | "inline";

/** How long a background AI run takes before the rows are refetched. */
const BACKGROUND_PROCESS_MS = 55_000;

interface AiProcessedRow {
	_id: string;
	aiProcessed: boolean | "processing";
}

export interface AiProcessMessages {
	/** Toast when an inline run is done. */
	done: string;
	failure: string;
	/** Toast when a background run has started. */
	started: string;
}

function withAiProcessed<TRow extends AiProcessedRow>(
	ids: string[],
	aiProcessed: AiProcessedRow["aiProcessed"]
) {
	return (rows: TRow[]): TRow[] =>
		rows.map((r) => (ids.includes(r._id) ? { ...r, aiProcessed } : r));
}

/** Runs the AI over some rows of an admin table and shows its state in them. */
export function useAiProcessing<TRow extends AiProcessedRow>(
	rows: AdminRows<TRow>,
	mode: AiProcessingMode
) {
	const runTask = useAdminTask();

	return async function processRows(
		ids: string[],
		request: () => Promise<AdminActionResult>,
		messages: AiProcessMessages
	): Promise<void> {
		if (mode === "background") {
			const ok = await rows.write({
				apply: withAiProcessed<TRow>(ids, "processing"),
				failure: messages.failure,
				request,
				success: messages.started,
			});
			if (ok) {
				setTimeout(rows.invalidate, BACKGROUND_PROCESS_MS);
			}
			return;
		}
		const ok = await runTask(request, {
			failure: messages.failure,
			success: messages.done,
		});
		if (ok) {
			rows.patch(withAiProcessed<TRow>(ids, true));
		}
	};
}
