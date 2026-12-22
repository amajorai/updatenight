"use client";

import {
	type NewsApi,
	NewsView,
} from "@updatenight/ui/components/admin/news/news-view";
import type { ComponentProps } from "react";
import { guardActions } from "@/src/lib/two-step/confirm";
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

const api = guardActions<NewsApi>({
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
});

export function NewsClient(
	props: Omit<ComponentProps<typeof NewsView>, "api">
) {
	return <NewsView api={api} {...props} />;
}
