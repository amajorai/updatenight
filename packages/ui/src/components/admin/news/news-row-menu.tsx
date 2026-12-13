"use client";

import {
	DropDrawerItem,
	DropDrawerSeparator,
} from "@updatenight/ui/components/drop-drawer";
import type { NewsRow, NewsStatus } from "@updatenight/ui/lib/admin/news";
import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	EditIcon,
	TrashIcon,
} from "lucide-react";

export interface NewsRowActions {
	edit: (row: NewsRow) => void;
	process: (id: string) => void;
	processingId: string | null;
	remove: (row: NewsRow) => void;
	setStatus: (row: NewsRow, status: NewsStatus) => void;
}

/** Row actions added to the news grid context menu. */
export function NewsRowMenuItems({
	actions,
	row,
}: {
	actions: NewsRowActions;
	row: NewsRow;
}) {
	const processing = actions.processingId === row._id;
	return (
		<>
			<DropDrawerItem onClick={() => actions.edit(row)}>
				<EditIcon className="mr-2 size-3.5" />
				Edit
			</DropDrawerItem>
			<DropDrawerItem
				disabled={processing}
				onClick={() => actions.process(row._id)}
			>
				<BotIcon className="mr-2 size-3.5" />
				{processing ? "Processing…" : "Process AI"}
			</DropDrawerItem>
			{row.status === "draft" ? (
				<DropDrawerItem onClick={() => actions.setStatus(row, "published")}>
					<CheckCircleIcon className="mr-2 size-3.5" />
					Publish
				</DropDrawerItem>
			) : (
				<DropDrawerItem onClick={() => actions.setStatus(row, "draft")}>
					<ArchiveIcon className="mr-2 size-3.5" />
					Unpublish
				</DropDrawerItem>
			)}
			<DropDrawerSeparator />
			<DropDrawerItem
				onClick={() => actions.remove(row)}
				variant="destructive"
			>
				<TrashIcon className="mr-2 size-3.5" />
				Delete
			</DropDrawerItem>
			<DropDrawerSeparator />
		</>
	);
}
