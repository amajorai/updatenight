"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { CheckIcon, FolderIcon, XIcon } from "lucide-react";
import type { MouseEvent, RefObject } from "react";
import type { SaveFailure } from "@/src/actions/save-actions";

export interface CollectionItem {
	_id: string;
	name: string;
}

/** The folders of a saved entry, and the row that names a new folder. */
export function SaveFolderList({
	collectionIds,
	collectionUpdating,
	collections,
	creatingFolder,
	handleCreateFolder,
	handleToggleCollection,
	newFolderInputRef,
	newFolderMode,
	newFolderName,
	saveError,
	saved,
	setNewFolderMode,
	setNewFolderName,
}: {
	collectionIds: string[];
	collectionUpdating: boolean;
	collections: CollectionItem[];
	creatingFolder: boolean;
	handleCreateFolder: () => Promise<void>;
	handleToggleCollection: (colId: string) => Promise<void>;
	newFolderInputRef: RefObject<HTMLInputElement | null>;
	newFolderMode: boolean;
	newFolderName: string;
	saveError: SaveFailure | null;
	saved: boolean;
	setNewFolderMode: (mode: boolean) => void;
	setNewFolderName: (name: string) => void;
}) {
	return (
		<div className="max-h-52 overflow-y-auto py-1">
			{collections.length === 0 && !newFolderMode && (
				<p className="px-3 py-3 text-center text-foreground/40 text-xs">
					No folders yet
				</p>
			)}
			{saveError === "unavailable" && saved && (
				<p
					className="px-3 py-2 text-center text-destructive text-xs"
					role="alert"
				>
					Folder changes could not be saved. Your previous folders were
					restored.
				</p>
			)}
			{collections.map((col) => {
				const active = collectionIds.includes(col._id);
				return (
					<Button
						className="flex h-auto w-full items-center justify-start gap-2.5 rounded-none px-3 py-2 text-left text-sm"
						disabled={collectionUpdating}
						key={col._id}
						onClick={() => handleToggleCollection(col._id)}
						variant="ghost"
					>
						<FolderIcon className="size-3.5 shrink-0 text-foreground/50" />
						<span className="flex-1 truncate text-foreground/80">
							{col.name}
						</span>
						{active && <CheckIcon className="size-3.5 shrink-0 text-primary" />}
					</Button>
				);
			})}

			{newFolderMode && (
				<div className="flex items-center gap-1.5 px-2 py-1.5">
					<FolderIcon className="size-3.5 shrink-0 text-foreground/40" />
					<Input
						className="h-7 flex-1 rounded-sm border-0 bg-foreground/8 text-sm placeholder:text-foreground/30 focus-visible:ring-1 focus-visible:ring-ring"
						disabled={creatingFolder || collectionUpdating}
						maxLength={100}
						onChange={(e) => setNewFolderName(e.target.value)}
						onKeyDown={(e) => {
							if (
								e.key === "Enter" &&
								!(e.nativeEvent.isComposing || e.keyCode === 229)
							) {
								handleCreateFolder();
							}
							if (e.key === "Escape") {
								setNewFolderMode(false);
								setNewFolderName("");
							}
						}}
						placeholder="Folder name"
						ref={newFolderInputRef}
						value={newFolderName}
					/>
					<Button
						className="text-foreground/50 hover:text-foreground/80"
						disabled={
							creatingFolder || collectionUpdating || !newFolderName.trim()
						}
						onClick={handleCreateFolder}
						size="icon-xs"
						variant="ghost"
					>
						<CheckIcon className="size-3.5" />
					</Button>
					<Button
						className="text-foreground/50 hover:text-foreground/80"
						onClick={() => {
							setNewFolderMode(false);
							setNewFolderName("");
						}}
						size="icon-xs"
						variant="ghost"
					>
						<XIcon className="size-3.5" />
					</Button>
				</div>
			)}
		</div>
	);
}

/** The row that takes the entry out of the library. */
export function RemoveFromLibrary({
	onClick,
}: {
	onClick: (e: MouseEvent) => void;
}) {
	return (
		<Button
			className="flex h-auto w-full items-center justify-start gap-2 rounded px-2 py-1.5 text-left text-red-400 text-xs hover:bg-red-500/10 hover:text-red-500"
			onClick={onClick}
			variant="ghost"
		>
			<XIcon className="size-3.5 shrink-0" />
			Remove from library
		</Button>
	);
}
