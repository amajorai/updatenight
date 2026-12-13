import type { ToolRequestRow } from "@updatenight/ui/components/admin/requests/requests-columns";
import { ToolRequestsView } from "@updatenight/ui/components/admin/requests/tool-requests-view";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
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

export const metadata: Metadata = { title: "Admin - Requests" };

export default async function AdminRequestsPage() {
	const items = await serverFetch<ToolRequestRow[]>("/api/tool-requests/admin");
	return (
		<ToolRequestsView
			api={{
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
			}}
			initialItems={items}
		/>
	);
}
