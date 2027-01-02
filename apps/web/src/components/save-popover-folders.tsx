"use client";

import { QUOTAS } from "@updatenight/config/constants";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	EditableField,
	useEditable,
} from "@updatenight/ui/components/editable";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import {
	CheckIcon,
	FolderIcon,
	FolderPlusIcon,
	PencilIcon,
	XIcon,
} from "lucide-react";
import Link from "next/link";
import type { MouseEvent, RefObject } from "react";
import { renameCollection, type SaveFailure } from "@/src/actions/save-actions";
import { getSaveErrorMessage } from "@/src/components/save-popover-messages";
import { SignInLink } from "@/src/components/sign-in-link";

export interface CollectionItem {
	_id: string;
	name: string;
}

/** A row under the folders, a finger tall on a touch screen. */
const PANEL_ROW =
	"flex h-auto w-full items-center justify-start gap-2 rounded px-2 py-1.5 text-left text-xs pointer-coarse:min-h-11";

const FOLDER_ROW =
	"flex h-auto min-w-0 flex-1 items-center justify-start gap-2.5 rounded-none px-3 py-2 text-left text-sm pointer-coarse:min-h-11";

/**
 * One folder: a click puts the entry in it or takes it out, the pencil at
 * its end or F2 renames it.
 */
function FolderRow({
	active,
	disabled,
	folder,
	onRenamed,
	onToggle,
}: {
	active: boolean;
	disabled: boolean;
	folder: CollectionItem;
	onRenamed: () => void;
	onToggle: () => void;
}) {
	const name = useEditable({
		label: "Folder name",
		maxLength: 100,
		onSave: async (next) => {
			const { ok } = await renameCollection({
				collectionId: folder._id,
				name: next,
			});
			if (ok) {
				onRenamed();
			}
			return ok || "Could not rename this folder. Try again.";
		},
		value: folder.name,
	});
	const icon = <FolderIcon className="size-3.5 shrink-0 text-foreground/50" />;
	const check = active && (
		<CheckIcon className="size-3.5 shrink-0 text-primary" />
	);
	return (
		<div className="group/folder flex items-center">
			{name.editing ? (
				<div
					className={cn(FOLDER_ROW, "border border-transparent font-medium")}
				>
					{icon}
					<EditableField className="flex-1 text-foreground/80" edit={name} />
					{check}
				</div>
			) : (
				<Button
					{...name.opener}
					aria-pressed={active}
					className={FOLDER_ROW}
					disabled={disabled}
					onClick={onToggle}
					variant="ghost"
				>
					{icon}
					<span className="flex-1 truncate text-foreground/80">
						{name.shown}
					</span>
					{check}
				</Button>
			)}
			<Button
				aria-label={`Rename ${name.shown}`}
				className="mx-1 pointer-coarse:mx-0 pointer-coarse:size-11 text-foreground/60 opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/folder:opacity-100 pointer-coarse:opacity-100"
				disabled={disabled}
				onClick={name.start}
				size="icon-xs"
				variant="ghost"
			>
				<PencilIcon className="size-3.5" />
			</Button>
		</div>
	);
}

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
	onRenamed,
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
	onRenamed: () => void;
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
				{collections?.map((col) => (
					<FolderRow
						active={collectionIds.includes(col._id)}
						disabled={collectionUpdating}
						folder={col}
						key={col._id}
						onRenamed={onRenamed}
						onToggle={() => handleToggleCollection(col._id)}
					/>
				))}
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
