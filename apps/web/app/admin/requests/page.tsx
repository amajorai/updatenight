import type { ToolRequestRow } from "@updatenight/ui/components/admin/requests/requests-columns";
import { ToolRequestsView } from "@updatenight/ui/components/admin/requests/tool-requests-view";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import {
	bulkDeleteRequestsAction,
	bulkMarkReviewedAction,
	markToolRequestReviewedAction,
} from "./actions";

export const metadata: Metadata = { title: "Admin - Requests" };

async function fetchToolRequests(): Promise<ToolRequestRow[]> {
	return await serverFetch<ToolRequestRow[]>("/api/tool-requests/admin");
}

export default async function AdminRequestsPage() {
	const items = await fetchToolRequests();
	return (
		<ToolRequestsView
			api={{
				bulkDelete: bulkDeleteRequestsAction,
				bulkMarkReviewed: bulkMarkReviewedAction,
				markReviewed: markToolRequestReviewedAction,
			}}
			initialItems={items}
		/>
	);
}
