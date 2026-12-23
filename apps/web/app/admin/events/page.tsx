import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAdminEventsAction } from "./actions";
import { AdminEventsClient } from "./events-client";

export const metadata: Metadata = {
	title: "Admin - Challenges",
};

export default async function AdminEventsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const events = await fetchAdminEventsAction();

	return <AdminEventsClient initialEvents={events} />;
}
