import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import type { RequestRow } from "./requests-list";
import { RequestsList } from "./requests-list";

export const metadata: Metadata = { title: "Admin - Requests" };

async function fetchToolRequests(): Promise<RequestRow[]> {
	return await serverFetch<RequestRow[]>("/api/tool-requests/admin");
}

export default async function AdminRequestsPage() {
	const items = await fetchToolRequests();
	return <RequestsList initialItems={items} />;
}
