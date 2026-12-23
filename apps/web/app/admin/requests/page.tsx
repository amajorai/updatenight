import type { ToolRequestRow } from "@updatenight/ui/components/admin/requests/requests-columns";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { ToolRequestsClient } from "./requests-client";

export const metadata: Metadata = { title: "Admin - Requests" };

export default async function AdminRequestsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const items = await serverFetch<ToolRequestRow[]>("/api/tool-requests/admin");
	return <ToolRequestsClient initialItems={items} />;
}
