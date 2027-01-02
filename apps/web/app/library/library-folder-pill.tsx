"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerShortcut,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import {
	EditableField,
	useEditable,
} from "@updatenight/ui/components/editable";
import { cn } from "@updatenight/ui/lib/utils";
import { Folder, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { renameCollectionAction } from "./actions";
import type { CollectionItem } from "./types";

/** A folder filter: a gallery pill that keeps its colour on hover. */
export function chipClass(on: boolean): string {
	return pillClass(
		on,
		cn("h-8 px-3.5", on && "hover:bg-foreground hover:text-background")
	);
}

/**
 * One folder of Saved: a click shows what is in it, a double click or F2
 * renames it, and its menu does that too, or deletes it.
 */
export function FolderPill({
	count,
	deleting,
	folder,
	onDelete,
	onRenamed,
	onToggle,
	onToggleBack,
	on,
}: {
	count: number;
	/** A folder is being deleted. */
	deleting: boolean;
	folder: CollectionItem;
	on: boolean;
	onDelete: () => void;
	onRenamed: (name: string) => void;
	onToggle: () => void;
	/** Shows what was shown before the last toggle. */
	onToggleBack: () => void;
}) {
	const name = useEditable({
		label: "Folder name",
		maxLength: 100,
		onSave: async (next) => {
			const { ok } = await renameCollectionAction(folder._id, next);
			if (ok) {
				onRenamed(next);
			}
			return ok || "Could not rename this folder. Try again.";
		},
		value: folder.name,
	});
	const icon = <Folder aria-hidden="true" className="size-3 shrink-0" />;
	const total = <span className="opacity-60">{count}</span>;
	return (
		<div className="inline-flex min-w-0 max-w-full items-center gap-0.5">
			{name.editing ? (
				<div
					className={cn(
						buttonVariants({ variant: "ghost" }),
						chipClass(on),
						"min-w-0 shrink"
					)}
				>
					{icon}
					<EditableField edit={name} />
					{total}
				</div>
			) : (
				<Button
					{...name.opener}
					aria-pressed={on}
					className={cn(chipClass(on), "min-w-0 shrink")}
					onClick={(event) => {
						// The second click of a double click is not one more toggle.
						if (event.detail < 2) {
							onToggle();
						}
					}}
					onDoubleClick={() => {
						onToggleBack();
						name.start();
					}}
					variant="ghost"
				>
					{icon}
					<span className="truncate">{name.shown}</span>
					{total}
				</Button>
			)}
			<DropDrawer>
				<DropDrawerTrigger
					aria-label={`More for ${name.shown}`}
					className={cn(CARD_MENU_TRIGGER, "pointer-coarse:size-11")}
					disabled={deleting}
				>
					<MoreHorizontal aria-hidden="true" className="size-4" />
				</DropDrawerTrigger>
				<DropDrawerContent align="end" className="w-48">
					<DropDrawerItem afterClose={name.start}>
						<Pencil aria-hidden="true" />
						Rename
						<DropDrawerShortcut>F2</DropDrawerShortcut>
					</DropDrawerItem>
					<DropDrawerItem afterClose={onDelete} variant="destructive">
						<Trash2 aria-hidden="true" />
						Delete folder
					</DropDrawerItem>
				</DropDrawerContent>
			</DropDrawer>
		</div>
	);
}
