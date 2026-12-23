import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAdminMailAction } from "./actions";
import { AdminMailPage } from "./mail-client";

export const metadata: Metadata = { title: "Mail addresses" };

export default async function AdminMailRoute() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const load = await fetchAdminMailAction();
	// Until the server has the Cloudflare settings the page does not exist; its
	// link is hidden too (src/lib/admin-mail/use-admin-mail-enabled.ts).
	if (load.state === "off") {
		redirect("/admin");
	}
	return <AdminMailPage initial={load} />;
}
