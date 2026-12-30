import type { Metadata } from "next";
import { AdminGate } from "../../../two-step-gate";
import { isAdminViewer } from "../../../viewer";
import { IssueClient } from "../../newsletter-client";

export const metadata: Metadata = { title: "Admin - Newsletter issue" };

export default async function AdminNewsletterIssuePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const { id } = await params;
	return <IssueClient id={id} />;
}
