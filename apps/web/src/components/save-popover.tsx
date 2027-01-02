"use client";

import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { cn } from "@updatenight/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { forgetKeptPagesAction } from "@/src/actions/kept-pages";
import type { SaveFailure } from "@/src/actions/save-actions";
import {
	createCollection,
	fetchSaveStatus,
	listCollections,
	savedEntryProblem,
	toggleSave,
	updateSaveCollections,
} from "@/src/actions/save-actions";
import { SaveMark } from "@/src/components/motion/save-mark";
import {
	type CollectionItem,
	NewFolderButton,
	NotSaved,
	RemoveFromSaved,
	SaveFolderList,
} from "@/src/components/save-popover-folders";
import {
	getSaveErrorMessage,
	getSavePopoverDescription,
	getSavePopoverTitle,
	saveButtonNames,
} from "@/src/components/save-popover-messages";
import {
	knownSaveStatus,
	showPendingSave,
	showServerSave,
	useEntrySaveStatus,
} from "@/src/components/save-popover-status";
import { useSavedLookup } from "@/src/components/use-saved-lookup";
import { persistCollectionUpdate } from "@/src/lib/collection-updates";
import { folderFirst, withFolderId } from "@/src/lib/folder-names";
import { entrySaves } from "@/src/lib/live-state";
import { isOfflineNow } from "@/src/lib/offline/online";
import {
	type OutboxKind,
	queueOffline,
	readPending,
	subscribeOutbox,
	WILL_SYNC_NOTICE,
} from "@/src/lib/offline/outbox";
import { warmSavedItemsWhenIdle } from "@/src/lib/offline/saved-warm";
import { useOnline } from "@/src/lib/offline/use-online";
import { useForgetOnClose } from "@/src/lib/use-forget-on-close";

interface SavePopoverProps {
	className?: string;
	entryId: string;
	initialCollectionIds?: string[];
	initialSaved?: boolean;
	initialSaveId?: string | null;
	/** What is saved, for the button's label: "Save Decepticon". */
	name?: string;
	/** "row" stands in the action row of a feed row, like the heart there. */
	size?: "sm" | "md" | "row";
}

const ICON_CLASS = { md: "size-5", row: "size-[22px]", sm: "size-4" };

/**
 * The button's size, with at least 44px to tap on a touch screen. In a card
 * the area grows mostly to the left and up, so the menu beside it keeps its
 * own taps.
 */
const SIZE_CLASS = {
	md: "relative size-10 pointer-coarse:after:absolute pointer-coarse:after:-inset-0.5",
	row: "size-9 rounded-full text-foreground pointer-coarse:size-11",
	sm: "relative size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:-right-0.5 pointer-coarse:after:-left-2.5",
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Coordinates async save, folder, and popover state; persistence and rollback are covered by separate tests.
export function SavePopover({
	entryId,
	initialSaved,
	initialSaveId,
	initialCollectionIds,
	className,
	name,
	size = "sm",
}: SavePopoverProps) {
	const [open, setOpen] = useState(false);
	const {
		collectionIds,
		saved,
		saveId,
		setCollectionIds,
		setSaved,
		setSaveId,
	} = useEntrySaveStatus(entryId, {
		initialCollectionIds,
		initialSaved,
		initialSaveId,
	});
	useSavedLookup(entryId, initialSaved);
	// Null until they are read.
	const [collections, setCollections] = useState<CollectionItem[] | null>(null);
	const [foldersFailed, setFoldersFailed] = useState(false);
	const [statusLoaded, setStatusLoaded] = useState(() =>
		knownSaveStatus(entryId, initialSaved)
	);
	const [saveError, setSaveError] = useState<SaveFailure | null>(null);
	const [loading, setLoading] = useState(false);
	/** The saves made here: each one lets the bookmark spring. */
	const [saves, setSaves] = useState(0);
	const [collectionUpdating, setCollectionUpdating] = useState(false);
	const foldersChanged = useForgetOnClose(open || collectionUpdating);
	const [newFolderMode, setNewFolderMode] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [creatingFolder, setCreatingFolder] = useState(false);
	const [newFolderError, setNewFolderError] = useState<SaveFailure | null>(
		null
	);
	const newFolderInputRef = useRef<HTMLInputElement>(null);
	// A save or unsave of this entry that waits in the outbox for a connection.
	const [pendingSync, setPendingSync] = useState<OutboxKind | null>(null);
	const hadPending = useRef(false);
	const online = useOnline();

	useEffect(() => {
		if (newFolderMode) {
			newFolderInputRef.current?.focus();
		}
	}, [newFolderMode]);

	useEffect(() => {
		let alive = true;
		const read = async () => {
			const waiting = await readPending(entryId);
			if (!alive) {
				return;
			}
			setPendingSync(waiting);
			if (waiting) {
				hadPending.current = true;
				showPendingSave(entryId, waiting);
				setStatusLoaded(false);
				return;
			}
			if (hadPending.current && !isOfflineNow()) {
				// It was sent (or given up on): show what the server holds now.
				hadPending.current = false;
				const status = await fetchSaveStatus(entryId);
				if (alive && !status.error) {
					showServerSave(entryId, status);
					setStatusLoaded(true);
				}
			}
		};
		read().catch(() => undefined);
		const stop = subscribeOutbox(() => {
			read().catch(() => undefined);
		});
		return () => {
			alive = false;
			stop();
		};
	}, [entryId]);

	/** Keeps a save or unsave for later. False when this device can not keep it. */
	const saveForLater = async (action: OutboxKind): Promise<boolean> => {
		const queued = await queueOffline(entryId, action);
		if (!queued) {
			setSaveError("offline");
			return false;
		}
		hadPending.current = true;
		setSaved(action === "save");
		setSaveId(null);
		setCollectionIds([]);
		setStatusLoaded(false);
		setSaveError(null);
		if (action === "unsave") {
			// The panel closes on an unsave, so say it here.
			toast(WILL_SYNC_NOTICE, { id: `un-will-sync-${entryId}` });
		}
		return true;
	};

	/** Shows the folders that were read; ones read before stay on a failure. */
	const showFolders = (read: CollectionItem[] | null) => {
		setFoldersFailed(read === null);
		if (read) {
			setCollections(read);
		}
	};

	const leaveNewFolder = () => {
		setNewFolderMode(false);
		setNewFolderName("");
		setNewFolderError(null);
	};

	/**
	 * Asks the server about a saved entry and loads the folders. This page can
	 * be old: another device may have removed the entry since. `stillSaved` is
	 * what to say when it did not.
	 */
	const readSaved = async (stillSaved: SaveFailure | null) => {
		const known = statusLoaded || knownSaveStatus(entryId, initialSaved);
		const changedAt = entrySaves.touchedAt(entryId);
		const [status, colsResult] = await Promise.all([
			fetchSaveStatus(entryId),
			listCollections(),
		]);
		showFolders(colsResult.collections);
		if (entrySaves.touchedAt(entryId) !== changedAt) {
			// Changed here while the answer was on its way: that is newer.
			return;
		}
		if (status.error && status.error !== "sign-in") {
			// It stays shown as saved: nothing says that it is not.
			if (!known) {
				setOpen(false);
				toast.error("Could not open your folders. Try again.");
			}
			return;
		}
		showServerSave(entryId, status);
		setStatusLoaded(true);
		setSaveError(savedEntryProblem(status) ?? stillSaved);
	};

	/** Saves the entry on the server, or keeps the save for later. */
	const saveNow = async () => {
		setLoading(true);
		try {
			const [saveResult, colsResult] = await Promise.all([
				toggleSave({ entryId, action: "save", collectionIds: [] }),
				listCollections(),
			]);
			if (saveResult.error === "offline") {
				// The request found no connection: keep the save for later.
				await saveForLater("save");
				return;
			}
			setSaved(saveResult.saved);
			setSaveId(saveResult.saveId);
			setCollectionIds(saveResult.collectionIds);
			setSaveError(saveResult.error ?? null);
			setStatusLoaded(saveResult.saved);
			showFolders(colsResult.collections);
			if (saveResult.saved) {
				// Keep the page of the new save ready for offline.
				warmSavedItemsWhenIdle(true);
				forgetKeptPagesAction().catch(() => undefined);
			}
		} catch {
			setSaved(false);
			setSaveError("unavailable");
		} finally {
			setLoading(false);
		}
	};

	const handleOpenChange = async (next: boolean) => {
		if (!next) {
			setOpen(false);
			setSaveError(null);
			leaveNewFolder();
			return;
		}

		setSaveError(null);
		if (saved && (pendingSync || isOfflineNow())) {
			// Folders need a connection: show the short panel, ask the server nothing.
			setOpen(true);
			return;
		}
		if (saved) {
			setOpen(true);
			await readSaved(null);
			return;
		}
		setSaves((count) => count + 1);
		if (isOfflineNow()) {
			await saveForLater("save");
		} else {
			await saveNow();
		}
		setOpen(true);
	};

	const handleUnsave = async (e: React.MouseEvent) => {
		e.stopPropagation();
		if (isOfflineNow()) {
			if (await saveForLater("unsave")) {
				setOpen(false);
			}
			return;
		}
		const before = { collectionIds, saveId };
		/** The save is still there, in the same folders. */
		const putBack = () => {
			setSaved(true);
			setSaveId(before.saveId);
			setCollectionIds(before.collectionIds);
			toast.error("Could not remove it from Saved. Try again.");
		};
		setSaved(false);
		setSaveId(null);
		setCollectionIds([]);
		setOpen(false);
		try {
			const result = await toggleSave({
				entryId,
				action: "unsave",
				saveId: before.saveId ?? undefined,
			});
			if (result.error === "offline" && (await saveForLater("unsave"))) {
				// The request found no connection: the unsave waits in the outbox.
				return;
			}
			if (result.error) {
				putBack();
				return;
			}
			forgetKeptPagesAction().catch(() => undefined);
		} catch {
			putBack();
		}
	};

	const persistCollectionIds = async (next: string[]) => {
		if (!(saved && saveId) || collectionUpdating) {
			return;
		}

		const previous = collectionIds;
		foldersChanged();
		setCollectionIds(next);
		setSaveError(null);
		setCollectionUpdating(true);
		const result = await persistCollectionUpdate({
			previous,
			next,
			update: (collectionIds) =>
				updateSaveCollections({ saveId, collectionIds }),
		});
		setCollectionIds(result.collectionIds);
		setSaveError(result.error ? "unavailable" : null);
		if (result.error) {
			// The entry or the folder may be gone since the panel opened.
			await readSaved("unavailable");
		}
		setCollectionUpdating(false);
	};

	/** The folders of the save, without ones deleted since the page loaded. */
	const heldFolders = () =>
		collections
			? collectionIds.filter((id) => collections.some((col) => col._id === id))
			: collectionIds;

	const handleToggleCollection = async (colId: string) => {
		if (!(saved && saveId) || collectionUpdating) {
			return;
		}
		const held = heldFolders();
		const next = held.includes(colId)
			? held.filter((id) => id !== colId)
			: [...held, colId];
		await persistCollectionIds(next);
	};

	const handleCreateFolder = async () => {
		const folderName = newFolderName.trim();
		if (!folderName || creatingFolder || collectionUpdating) {
			return;
		}
		setCreatingFolder(true);
		setNewFolderError(null);
		const { collection, error } = await createCollection({ name: folderName });
		if (collection) {
			setCollections((prev) => folderFirst(collection, prev));
			await persistCollectionIds(withFolderId(heldFolders(), collection._id));
			leaveNewFolder();
		} else {
			// The name stays, to try again.
			setNewFolderError(error ?? "unavailable");
		}
		setCreatingFolder(false);
	};

	// Without a connection, or while a change waits, only the short panel shows.
	const limited = Boolean(pendingSync) || !online;

	return (
		<PopoverDrawer onOpenChange={handleOpenChange} open={open}>
			{/* Always visible at rest, so touch and keyboard users can reach Save. */}
			<PopoverDrawerTrigger
				{...saveButtonNames(saved, name)}
				className={cn(
					"inline-flex shrink-0 items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
					// The bookmark is Save and never red: red is for Like.
					saved
						? "text-foreground hover:bg-foreground/10"
						: "text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
					SIZE_CLASS[size],
					loading && "cursor-wait opacity-70",
					className
				)}
				data-pending-sync={pendingSync ?? undefined}
				disabled={loading}
				onClick={(e) => e.stopPropagation()}
			>
				<SaveMark className={ICON_CLASS[size]} saved={saved} saves={saves} />
			</PopoverDrawerTrigger>

			<PopoverDrawerContent
				align="start"
				aria-label={getSavePopoverTitle(saved, saveError)}
				className="w-64 gap-0 rounded-xl p-0"
				// On phones the rows bring their own padding and lines.
				drawerClassName="gap-0 px-2"
				onClick={(e) => e.stopPropagation()}
				side="bottom"
				sideOffset={6}
			>
				<div className="border-foreground/8 border-b px-3 py-2.5">
					<p className="font-medium text-foreground text-sm">
						{getSavePopoverTitle(saved, saveError)}
					</p>
					<p className="mt-0.5 text-foreground/60 text-xs">
						{pendingSync
							? WILL_SYNC_NOTICE
							: getSavePopoverDescription(saved, saveError)}
					</p>
				</div>

				{saved && limited && (
					<>
						<p
							className="px-3 py-3 text-foreground/60 text-xs leading-relaxed"
							data-testid="save-offline-note"
						>
							{pendingSync
								? "Saved on this device. It is added to Saved when you're back online."
								: "You're offline. Folders need a connection."}
						</p>
						{saveError === "offline" && (
							<p className="px-3 pb-2 text-destructive text-xs" role="alert">
								{getSaveErrorMessage(saveError)}
							</p>
						)}
						<div className="border-foreground/8 border-t px-1 py-1.5">
							<RemoveFromSaved onClick={handleUnsave} />
						</div>
					</>
				)}
				{saved && !limited && (
					<>
						<SaveFolderList
							collectionIds={collectionIds}
							collections={collections}
							collectionUpdating={collectionUpdating}
							creatingFolder={creatingFolder}
							failed={foldersFailed}
							handleCreateFolder={handleCreateFolder}
							handleToggleCollection={handleToggleCollection}
							newFolderError={newFolderError}
							newFolderInputRef={newFolderInputRef}
							newFolderMode={newFolderMode}
							newFolderName={newFolderName}
							onLeaveNewFolder={leaveNewFolder}
							onRenamed={foldersChanged}
							saveError={saveError}
							setNewFolderName={setNewFolderName}
						/>
						<div className="border-foreground/8 border-t px-1 py-1.5">
							{!newFolderMode && (
								<NewFolderButton onClick={() => setNewFolderMode(true)} />
							)}
							<RemoveFromSaved onClick={handleUnsave} />
						</div>
					</>
				)}
				{!saved && (
					<NotSaved
						error={saveError}
						onLeave={() => setOpen(false)}
						onSaveAgain={saveNow}
						saving={loading}
					/>
				)}
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
