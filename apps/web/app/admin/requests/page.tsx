import type { ToolRequestRow } from "@updatenight/ui/components/admin/requests/requests-columns";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import { isAdminViewer } from "../viewer";
import { ToolRequestsClient } from "./requests-client";

export const metadata: Metadata = { title: "Admin - Requests" };

export default async function AdminRequestsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const items = await serverFetch<ToolRequestRow[]>("/api/tool-requests/admin");
	return <ToolRequestsClient initialItems={items} />;
}
