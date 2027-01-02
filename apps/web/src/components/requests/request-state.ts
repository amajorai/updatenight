import type {
	OwnToolRequest,
	ToolRequestStatus,
} from "@updatenight/types/tool-request";
import type { BadgeState } from "@updatenight/ui/lib/badge-classes";
import { sourceHost } from "@/src/lib/news";

/** Where a request stands, as its sender reads it. */
export const REQUEST_STATES: Record<
	ToolRequestStatus,
	{ label: string; state: BadgeState }
> = {
	approved: { label: "In the directory", state: "good" },
	pending: { label: "Waiting for review", state: "waiting" },
	rejected: { label: "Not added", state: "bad" },
	// The closed state from before approve and reject.
	reviewed: { label: "Reviewed", state: "off" },
};

/** The best name there is for what was asked for. */
export function requestName(request: OwnToolRequest): string {
	return (
		request.entry?.name ||
		request.name ||
		request.ogTitle ||
		sourceHost(request.url) ||
		request.url
	);
}

/** The requests with an answer that their sender has not seen yet. */
export function newAnswerIds(requests: readonly OwnToolRequest[]): string[] {
	return requests
		.filter(
			({ decisionSeenAt, status }) =>
				!decisionSeenAt && (status === "approved" || status === "rejected")
		)
		.map(({ _id }) => _id);
}
