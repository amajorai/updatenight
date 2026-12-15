import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAdminViewer } from "../viewer";
import { fetchAdminMailAction } from "./actions";
import { AdminMailPage } from "./mail-client";

export const metadata: Metadata = { title: "Mail addresses" };

export default async function AdminMailRoute() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const load = await fetchAdminMailAction();
	// Until the server has the Cloudflare settings the page does not exist; its
	// link is hidden too (src/lib/admin-mail/use-admin-mail-enabled.ts).
	if (load.state === "off") {
		redirect("/admin");
	}
	return <AdminMailPage initial={load} />;
}
