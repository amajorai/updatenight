"use client";

import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import type {
	EntryRow,
	EntryStatusChange,
} from "@updatenight/ui/lib/admin/entries";
import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	EditIcon,
	FlagIcon,
	TrashIcon,
} from "lucide-react";

export interface EntryRowActions {
	edit: (row: EntryRow) => void;
	openRequests: (row: EntryRow) => void;
	process: (id: string) => void;
	remove: (row: EntryRow) => void;
	setStatus: (id: string, status: EntryStatusChange) => void;
}

/** Row actions added to the entries grid context menu. */
export function EntryRowMenuItems({
	actions,
	row,
}: {
	actions: EntryRowActions;
	row: EntryRow;
}) {
	return (
		<>
			<DropdownMenuItem onClick={() => actions.edit(row)}>
				<EditIcon className="mr-2 size-3.5" />
				Edit full form
			</DropdownMenuItem>
			<DropdownMenuItem onClick={() => actions.openRequests(row)}>
				<FlagIcon className="mr-2 size-3.5" />
				Update requests
				{row.pendingRequests > 0 && (
					<span className="ml-auto rounded-full bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-500 text-xs">
						{row.pendingRequests}
					</span>
				)}
			</DropdownMenuItem>
			<DropdownMenuItem
				disabled={row.status === "published"}
				onClick={() => actions.setStatus(row._id, "published")}
			>
				<CheckCircleIcon className="mr-2 size-3.5" />
				Publish
			</DropdownMenuItem>
			<DropdownMenuItem
				disabled={row.status === "archived"}
				onClick={() => actions.setStatus(row._id, "archived")}
			>
				<ArchiveIcon className="mr-2 size-3.5" />
				Archive
			</DropdownMenuItem>
			<DropdownMenuItem onClick={() => actions.process(row._id)}>
				<BotIcon className="mr-2 size-3.5" />
				Process AI
			</DropdownMenuItem>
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
