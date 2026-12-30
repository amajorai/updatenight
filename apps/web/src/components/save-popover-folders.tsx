"use client";

import { QUOTAS } from "@updatenight/config/constants";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { CheckIcon, FolderIcon, FolderPlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import type { MouseEvent, RefObject } from "react";
import type { SaveFailure } from "@/src/actions/save-actions";
import { getSaveErrorMessage } from "@/src/components/save-popover-messages";
import { SignInLink } from "@/src/components/sign-in-link";

export interface CollectionItem {
	_id: string;
	name: string;
}

/** A row under the folders, a finger tall on a touch screen. */
const PANEL_ROW =
	"flex h-auto w-full items-center justify-start gap-2 rounded px-2 py-1.5 text-left text-xs pointer-coarse:min-h-11";

/** What stands in place of the folders while there are none to show. */
function folderNote(collections: CollectionItem[] | null, failed: boolean) {
	if (failed && !collections) {
		return "Could not load your folders. Close this panel and try again.";
	}
	return collections ? "No folders yet" : "Loading your folders";
}

/** Why a folder was not made; the limit of a free account has a way out. */
export function NewFolderProblem({ limit }: { limit: boolean }) {
	return (
		<p className="text-destructive text-xs leading-relaxed" role="alert">
			{limit ? (
				<>
					A free account has {QUOTAS.freeFolderMax} folders.{" "}
					<Link className="font-medium underline" href="/pricing">
						Upgrade to Pro
					</Link>{" "}
					for more.
				</>
			) : (
				"Could not create the folder. Try again."
			)}
		</p>
	);
}

/** The folders of a saved entry, and the row that names a new folder. */
export function SaveFolderList({
	collectionIds,
	collectionUpdating,
	collections,
	creatingFolder,
	failed,
	handleCreateFolder,
	handleToggleCollection,
	newFolderError,
	newFolderInputRef,
	newFolderMode,
	newFolderName,
	onLeaveNewFolder,
	saveError,
	setNewFolderName,
}: {
	collectionIds: string[];
	collectionUpdating: boolean;
	/** Null until they are read. */
	collections: CollectionItem[] | null;
	creatingFolder: boolean;
	/** The folders could not be read. */
	failed: boolean;
	handleCreateFolder: () => Promise<void>;
	handleToggleCollection: (colId: string) => Promise<void>;
	newFolderError: SaveFailure | null;
	newFolderInputRef: RefObject<HTMLInputElement | null>;
	newFolderMode: boolean;
	newFolderName: string;
	onLeaveNewFolder: () => void;
	saveError: SaveFailure | null;
	setNewFolderName: (name: string) => void;
}) {
	return (
		<>
			<div className="max-h-52 overflow-y-auto py-1">
				{!(collections?.length || newFolderMode) && (
					<p className="px-3 py-3 text-center text-foreground/65 text-xs">
						{folderNote(collections, failed)}
					</p>
				)}
				{saveError === "unavailable" && (
					<p
						className="px-3 py-2 text-center text-destructive text-xs"
						role="alert"
					>
						Folder changes could not be saved. Your previous folders were
						restored.
					</p>
				)}
				{collections?.map((col) => {
					const active = collectionIds.includes(col._id);
					return (
						<Button
							aria-pressed={active}
							className="flex h-auto pointer-coarse:min-h-11 w-full items-center justify-start gap-2.5 rounded-none px-3 py-2 text-left text-sm"
							disabled={collectionUpdating}
							key={col._id}
							onClick={() => handleToggleCollection(col._id)}
							variant="ghost"
						>
							<FolderIcon className="size-3.5 shrink-0 text-foreground/50" />
							<span className="flex-1 truncate text-foreground/80">
								{col.name}
							</span>
							{active && (
								<CheckIcon className="size-3.5 shrink-0 text-primary" />
							)}
						</Button>
					);
				})}
			</div>

			{newFolderMode && (
				<div className="px-3 pb-1.5">
					<div className="flex items-center gap-1.5">
						<FolderIcon className="size-3.5 shrink-0 text-foreground/50" />
						<Input
							aria-label="Folder name"
							className="h-7 pointer-coarse:h-11 min-w-0 flex-1 rounded-sm border-0 bg-foreground/8 text-sm placeholder:text-foreground/60 focus-visible:ring-1 focus-visible:ring-ring"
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
									onLeaveNewFolder();
								}
							}}
							placeholder="Folder name"
							ref={newFolderInputRef}
							value={newFolderName}
						/>
						<Button
							aria-label="Create folder"
							className="pointer-coarse:size-11 text-foreground/60 hover:text-foreground"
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
							aria-label="Cancel folder creation"
							className="pointer-coarse:size-11 text-foreground/60 hover:text-foreground"
							onClick={onLeaveNewFolder}
							size="icon-xs"
							variant="ghost"
						>
							<XIcon className="size-3.5" />
						</Button>
					</div>
					{newFolderError && (
						<div className="pt-1.5">
							<NewFolderProblem limit={newFolderError === "limit"} />
						</div>
					)}
				</div>
			)}
		</>
	);
}

/** The row that asks for the name of a new folder. */
export function NewFolderButton({ onClick }: { onClick: () => void }) {
	return (
		<Button
			className={cn(PANEL_ROW, "text-foreground/70 hover:text-foreground")}
			onClick={onClick}
			variant="ghost"
		>
			<FolderPlusIcon className="size-3.5 shrink-0" />
			New folder
		</Button>
	);
}

/** The row that takes the entry out of Saved. */
export function RemoveFromSaved({
	onClick,
}: {
	onClick: (e: MouseEvent) => void;
}) {
	return (
		<Button
			className={cn(
				PANEL_ROW,
				"text-red-700 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-400"
			)}
			onClick={onClick}
			variant="ghost"
		>
			<XIcon className="size-3.5 shrink-0" />
			Remove from Saved
		</Button>
	);
}

/** The panel of an entry that is not saved: why, and what to do. */
export function NotSaved({
	error,
	onLeave,
	onSaveAgain,
	saving,
}: {
	error: SaveFailure | null;
	onLeave: () => void;
	onSaveAgain: () => void;
	saving: boolean;
}) {
	const wayOut = cn(
		buttonVariants({ variant: "default", size: "sm" }),
		"w-full"
	);
	return (
		<div className="px-3 py-3">
			<p className="mb-3 text-foreground/60 text-xs leading-relaxed">
				{getSaveErrorMessage(error)}
			</p>
			{error === "removed" && (
				<Button
					className="w-full"
					disabled={saving}
					onClick={onSaveAgain}
					size="sm"
				>
					Save again
				</Button>
			)}
			{error === "limit" && (
				<Link className={wayOut} href="/pricing" onClick={onLeave}>
					Upgrade plan
				</Link>
			)}
			{!["limit", "offline", "removed", "unavailable"].includes(
				error ?? ""
			) && <SignInLink className={wayOut} onClick={onLeave} />}
		</div>
	);
}
