import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { NewsletterClient } from "./newsletter-client";

export const metadata: Metadata = { title: "Admin - Newsletter" };

export default async function AdminNewsletterPage() {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	return <NewsletterClient />;
}
