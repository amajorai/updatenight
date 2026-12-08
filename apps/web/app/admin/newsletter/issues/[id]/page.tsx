import type { Metadata } from "next";
import { IssueClient } from "../../newsletter-client";

export const metadata: Metadata = { title: "Admin - Newsletter issue" };

export default async function AdminNewsletterIssuePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	return <IssueClient id={id} />;
}
