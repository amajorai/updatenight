"use client";

import type { ConfirmOptions } from "@updatenight/ui/components/confirm-dialog";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	EditIcon,
	TrashIcon,
} from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";
import type { NewsRow } from "./actions";
import {
	deleteNewsAction,
	publishNewsAction,
	unpublishNewsAction,
} from "./actions";

interface NewsRowMenuItemsProps {
	confirm: (options: ConfirmOptions) => Promise<boolean>;
	handleProcess: (id: string) => Promise<void>;
	invalidate: () => void;
	patchCache: (updater: (prev: NewsRow[]) => NewsRow[]) => void;
	processingId: string | null;
	row: NewsRow;
	setEditItem: Dispatch<SetStateAction<NewsRow | null>>;
	setFormError: Dispatch<SetStateAction<string | null>>;
}

// Row actions added to the news grid context menu
export function NewsRowMenuItems({
	confirm,
	handleProcess,
	invalidate,
	patchCache,
	processingId,
	row,
	setEditItem,
	setFormError,
}: NewsRowMenuItemsProps) {
	return (
		<>
			<DropdownMenuItem
				onClick={() => {
					setFormError(null);
					setEditItem(row);
				}}
			>
				<EditIcon className="mr-2 size-3.5" />
				Edit
			</DropdownMenuItem>
			<DropdownMenuItem
				disabled={processingId === row._id}
				onClick={() => handleProcess(row._id)}
			>
				<BotIcon className="mr-2 size-3.5" />
				{processingId === row._id ? "Processing…" : "Process AI"}
			</DropdownMenuItem>
			{row.status === "draft" ? (
				<DropdownMenuItem
					onClick={async () => {
						patchCache((prev) =>
							prev.map((r) =>
								r._id === row._id ? { ...r, status: "published" } : r
							)
						);
						const result = await publishNewsAction(row._id);
						if (!result.ok) {
							invalidate();
							toast.error(result.error ?? "Failed");
							return;
						}
						toast.success("Published");
					}}
				>
					<CheckCircleIcon className="mr-2 size-3.5" />
					Publish
				</DropdownMenuItem>
			) : (
				<DropdownMenuItem
					onClick={async () => {
						patchCache((prev) =>
							prev.map((r) =>
								r._id === row._id ? { ...r, status: "draft" } : r
							)
						);
						const result = await unpublishNewsAction(row._id);
						if (!result.ok) {
							invalidate();
							toast.error(result.error ?? "Failed");
							return;
						}
						toast.success("Unpublished");
					}}
				>
					<ArchiveIcon className="mr-2 size-3.5" />
					Unpublish
				</DropdownMenuItem>
			)}
			<DropdownMenuSeparator />
			<DropdownMenuItem
				onClick={async () => {
					const confirmed = await confirm({
						title: `Delete "${row.title}"?`,
						description:
							"This news item is deleted permanently. This cannot be undone.",
						actionLabel: "Delete news item",
						destructive: true,
					});
					if (!confirmed) {
						return;
					}
					patchCache((prev) => prev.filter((r) => r._id !== row._id));
					const result = await deleteNewsAction(row._id);
					if (!result.ok) {
						invalidate();
						toast.error(result.error ?? "Failed");
						return;
					}
					toast.success("Deleted");
				}}
				variant="destructive"
			>
				<TrashIcon className="mr-2 size-3.5" />
				Delete
			</DropdownMenuItem>
			<DropdownMenuSeparator />
		</>
	);
}
