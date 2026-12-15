import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import { fetchOutreachAction } from "./actions";
import { OutreachPage } from "./outreach-client";

export const metadata: Metadata = { title: "Outreach" };

export default async function AdminOutreachRoute() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const load = await fetchOutreachAction();
	return <OutreachPage initial={load} />;
}
