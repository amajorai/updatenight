import { NewsView } from "@updatenight/ui/components/admin/news/news-view";
import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import {
	bulkDeleteNewsAction,
	bulkProcessNewsAction,
	bulkPublishNewsAction,
	createNewsAction,
	deleteNewsAction,
	fetchAdminNews,
	processNewsAction,
	publishNewsAction,
	unpublishNewsAction,
	updateNewsAction,
} from "./actions";

export const metadata: Metadata = {
	title: "Admin - News",
};

export default async function AdminNewsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const news = await fetchAdminNews();

	return (
		<NewsView
			api={{
				// The API queues the AI run and answers at once.
				aiProcessing: "background",
				bulkDelete: bulkDeleteNewsAction,
				bulkProcess: bulkProcessNewsAction,
				bulkPublish: bulkPublishNewsAction,
				create: createNewsAction,
				fetchAll: fetchAdminNews,
				process: processNewsAction,
				publish: publishNewsAction,
				remove: deleteNewsAction,
				unpublish: unpublishNewsAction,
				update: updateNewsAction,
			}}
			initialItems={news}
		/>
	);
}
