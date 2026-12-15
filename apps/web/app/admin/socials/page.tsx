import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminViewer } from "../viewer";
import { fetchAdminSocialsAction } from "./actions";
import { AdminSocialsPage } from "./socials-client";

export const metadata: Metadata = { title: "Socials" };

export default async function AdminSocialsRoute() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const load = await fetchAdminSocialsAction();
	// Until the switch is on and the API serves it, the page does not exist;
	// its link is hidden too (src/lib/admin-socials/use-admin-socials-enabled.ts).
	if (load.state === "off") {
		redirect("/admin");
	}
	return <AdminSocialsPage initial={load} />;
}
