"use client";

import {
	type ToolRequestsApi,
	ToolRequestsView,
} from "@updatenight/ui/components/admin/requests/tool-requests-view";
import type { ComponentProps } from "react";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	approveToolRequestAction,
	bulkDeleteRequestsAction,
	bulkMarkReviewedAction,
	fetchToolRequestsAction,
	markToolRequestReviewedAction,
	rejectToolRequestAction,
	reopenToolRequestAction,
	rerunToolRequestAiAction,
	saveToolRequestDraftAction,
} from "./actions";

const api = guardActions<ToolRequestsApi>({
	bulkDelete: bulkDeleteRequestsAction,
	bulkMarkReviewed: bulkMarkReviewedAction,
	list: fetchToolRequestsAction,
	markReviewed: markToolRequestReviewedAction,
	review: {
		approve: approveToolRequestAction,
		reject: rejectToolRequestAction,
		reopen: reopenToolRequestAction,
		rerunAi: rerunToolRequestAiAction,
		saveDraft: saveToolRequestDraftAction,
	},
});

export function ToolRequestsClient(
	props: Omit<ComponentProps<typeof ToolRequestsView>, "api">
) {
	return <ToolRequestsView api={api} {...props} />;
}
