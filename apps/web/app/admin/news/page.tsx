import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import { fetchAdminNews } from "./actions";
import { NewsClient } from "./news-client";

export const metadata: Metadata = {
	title: "Admin - News",
};

export default async function AdminNewsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const news = await fetchAdminNews();

	return <NewsClient initialItems={news} />;
}
