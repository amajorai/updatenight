import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchReportsAction } from "./actions";
import { ReportsList } from "./reports-client";

export const metadata: Metadata = { title: "Admin - Reports" };

export default async function AdminReportsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const items = await fetchReportsAction("open");
	return <ReportsList items={items} />;
}
