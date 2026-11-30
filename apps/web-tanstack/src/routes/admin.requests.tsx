import { createFileRoute } from "@tanstack/react-router";
import type { ToolRequestRow } from "@updatenight/ui/components/admin/requests/requests-columns";
import {
	type ToolRequestsApi,
	ToolRequestsView,
} from "@updatenight/ui/components/admin/requests/tool-requests-view";
import { errorMessage } from "@updatenight/ui/lib/admin/action-result";
import {
	fetchToolRequests,
	markToolRequestReviewed,
} from "@/lib/request-tool-actions";

export const Route = createFileRoute("/admin/requests")({
	loader: () => fetchToolRequests(),
	component: AdminRequests,
});

async function markReviewed(id: string): Promise<void> {
	const result = await markToolRequestReviewed({ data: { id } });
	if (!result.ok) {
		throw new Error("Failed to update request.");
	}
}

// This app has one server function per request and none to delete requests.
const requestsApi: ToolRequestsApi = {
	bulkMarkReviewed: async (ids) => {
		try {
			await Promise.all(ids.map(markReviewed));
			return { ok: true };
		} catch (error) {
			return { ok: false, error: errorMessage(error, "Bulk update failed") };
		}
	},
	markReviewed,
};

function AdminRequests() {
	const items: ToolRequestRow[] = Route.useLoaderData();
	return <ToolRequestsView api={requestsApi} initialItems={items} />;
}
