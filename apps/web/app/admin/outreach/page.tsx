import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchOutreachAction } from "./actions";
import { OutreachPage } from "./outreach-client";

export const metadata: Metadata = { title: "Outreach" };

export default async function AdminOutreachRoute() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const load = await fetchOutreachAction();
	return <OutreachPage initial={load} />;
}
