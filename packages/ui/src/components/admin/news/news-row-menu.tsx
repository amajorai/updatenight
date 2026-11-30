"use client";

import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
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
			<DropdownMenuItem onClick={() => actions.edit(row)}>
				<EditIcon className="mr-2 size-3.5" />
				Edit
			</DropdownMenuItem>
			<DropdownMenuItem
				disabled={processing}
				onClick={() => actions.process(row._id)}
			>
				<BotIcon className="mr-2 size-3.5" />
				{processing ? "Processing…" : "Process AI"}
			</DropdownMenuItem>
			{row.status === "draft" ? (
				<DropdownMenuItem onClick={() => actions.setStatus(row, "published")}>
					<CheckCircleIcon className="mr-2 size-3.5" />
					Publish
				</DropdownMenuItem>
			) : (
				<DropdownMenuItem onClick={() => actions.setStatus(row, "draft")}>
					<ArchiveIcon className="mr-2 size-3.5" />
					Unpublish
				</DropdownMenuItem>
			)}
			<DropdownMenuSeparator />
			<DropdownMenuItem
				onClick={() => actions.remove(row)}
				variant="destructive"
			>
				<TrashIcon className="mr-2 size-3.5" />
				Delete
			</DropdownMenuItem>
			<DropdownMenuSeparator />
		</>
	);
}
