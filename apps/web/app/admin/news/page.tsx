import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAdminNews } from "./actions";
import { NewsClient } from "./news-client";

export const metadata: Metadata = {
	title: "Admin - News",
};

export default async function AdminNewsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const news = await fetchAdminNews();

	return <NewsClient initialItems={news} />;
}
