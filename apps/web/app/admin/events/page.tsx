import type { Metadata } from "next";
import { fetchAdminEventsAction } from "./actions";
import { AdminEventsClient } from "./events-client";

export const metadata: Metadata = {
	title: "Admin - Challenges",
};

export default async function AdminEventsPage() {
	const events = await fetchAdminEventsAction();

	return <AdminEventsClient initialEvents={events} />;
}
