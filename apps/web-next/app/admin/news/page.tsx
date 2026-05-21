import type { Metadata } from "next";
import { fetchAdminNews } from "./actions";
import { NewsClient } from "./news-client";

export const metadata: Metadata = {
	title: "Admin - News",
};

export default async function AdminNewsPage() {
	const news = await fetchAdminNews();

	return <NewsClient initialData={news} />;
}
