import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import { fetchAdminEventsAction } from "./actions";
import { AdminEventsClient } from "./events-client";

export const metadata: Metadata = {
	title: "Admin - Challenges",
};

export default async function AdminEventsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const events = await fetchAdminEventsAction();

	return <AdminEventsClient initialEvents={events} />;
}
