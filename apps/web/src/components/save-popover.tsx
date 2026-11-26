"use client";

import {
	IconCheck,
	IconFolder,
	IconFolderPlus,
	IconHeart,
	IconHeartFilled,
	IconSparkles,
	IconX,
} from "@tabler/icons-react";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@updatenight/ui/components/popover";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SaveFailure } from "@/src/actions/save-actions";
import {
	createCollection,
	fetchSaveStatus,
	listCollections,
	toggleSave,
	updateSaveCollections,
} from "@/src/actions/save-actions";
import { persistCollectionUpdate } from "@/src/lib/collection-updates";

interface CollectionItem {
	_id: string;
	name: string;
}

interface SavePopoverProps {
	alwaysVisible?: boolean;
	className?: string;
	entryId: string;
	initialCollectionIds?: string[];
	initialSaved?: boolean;
	initialSaveId?: string | null;
	isPro?: boolean;
	ogImage?: string;
	size?: "sm" | "md";
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Coordinates async save, folder, and popover state; persistence and rollback are covered by separate tests.
export function SavePopover({
	entryId,
	initialSaved,
	initialSaveId,
	initialCollectionIds,
	alwaysVisible = false,
	className,
	isPro = false,
	ogImage,
	size = "sm",
}: SavePopoverProps) {
	const [open, setOpen] = useState(false);
	const [saved, setSaved] = useState(initialSaved ?? false);
	const [saveId, setSaveId] = useState<string | null>(initialSaveId ?? null);
	const [collectionIds, setCollectionIds] = useState<string[]>(
		initialCollectionIds ?? []
	);
	const [collections, setCollections] = useState<CollectionItem[]>([]);
	const [statusLoaded, setStatusLoaded] = useState(initialSaved !== undefined);
	const [saveError, setSaveError] = useState<SaveFailure | null>(null);
	const [loading, setLoading] = useState(false);
	const [collectionUpdating, setCollectionUpdating] = useState(false);
	const [newFolderMode, setNewFolderMode] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [creatingFolder, setCreatingFolder] = useState(false);
	const newFolderInputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (newFolderMode) {
			newFolderInputRef.current?.focus();
		}
	}, [newFolderMode]);

	const handleOpenChange = async (next: boolean) => {
		if (!next) {
			setOpen(false);
			setSaveError(null);
			setNewFolderMode(false);
			setNewFolderName("");
			return;
		}

		setSaveError(null);
		if (saved) {
			setOpen(true);
			const [statusResult, colsResult] = await Promise.all([
				statusLoaded
					? Promise.resolve({ saved, saveId, collectionIds })
					: fetchSaveStatus(entryId),
				listCollections(),
			]);
			if (!statusLoaded) {
				setSaved(statusResult.saved);
				setSaveId(statusResult.saveId);
				setCollectionIds(statusResult.collectionIds);
				setStatusLoaded(true);
				if (!statusResult.saved) {
					setSaveError("sign-in");
				}
			}
			setCollections(colsResult.collections);
			return;
		}
		setSaveError(null);
		setLoading(true);
		try {
			const [saveResult, colsResult] = await Promise.all([
				toggleSave({ entryId, action: "save", collectionIds: [] }),
				listCollections(),
			]);
			setSaved(saveResult.saved);
			setSaveId(saveResult.saveId);
			setCollectionIds(saveResult.collectionIds);
			setSaveError(saveResult.error ?? null);
			setStatusLoaded(saveResult.saved);
			setCollections(colsResult.collections);
		} catch {
			setSaved(false);
			setSaveError("unavailable");
		} finally {
			setLoading(false);
		}

		setOpen(true);
	};

	const handleUnsave = async (e: React.MouseEvent) => {
		e.stopPropagation();
		const prevSaveId = saveId;
		setSaved(false);
		setSaveId(null);
		setCollectionIds([]);
		setOpen(false);
		try {
			const result = await toggleSave({
				entryId,
				action: "unsave",
				saveId: prevSaveId ?? undefined,
			});
			if (result.error) {
				setSaved(true);
				setSaveId(prevSaveId);
				setSaveError(result.error);
				setOpen(true);
			}
		} catch {
			setSaved(true);
			setSaveId(prevSaveId);
		}
	};

	const persistCollectionIds = async (next: string[]) => {
		if (!(saved && saveId) || collectionUpdating) {
			return;
		}

		const previous = collectionIds;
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
		setCollectionUpdating(false);
	};

	const handleToggleCollection = async (colId: string) => {
		if (!(saved && saveId) || collectionUpdating) {
			return;
		}
		const next = collectionIds.includes(colId)
			? collectionIds.filter((id) => id !== colId)
			: [...collectionIds, colId];
		await persistCollectionIds(next);
	};

	const handleCreateFolder = async () => {
		const name = newFolderName.trim();
		if (!name || creatingFolder || collectionUpdating) {
			return;
		}
		setCreatingFolder(true);
		const result = await createCollection({ name });
		if (result.collection) {
			setCollections((prev) => [result.collection as CollectionItem, ...prev]);
			if (saved && saveId) {
				const next = [...collectionIds, result.collection._id];
				await persistCollectionIds(next);
			}
		}
		setNewFolderName("");
		setNewFolderMode(false);
		setCreatingFolder(false);
	};

	const iconSize = size === "md" ? "size-5" : "size-5";

	function getTriggerColorClass() {
		if (alwaysVisible) {
			return saved
				? "text-red-400 hover:text-red-300"
				: "text-foreground/40 hover:text-red-300";
		}
		const bgClass = ogImage
			? "bg-black/25 hover:bg-black/40"
			: "bg-black/50 hover:bg-black/70";
		const colorClass = saved
			? "text-red-400 hover:text-red-300"
			: "text-white/80 hover:text-red-300";
		return cn("relative overflow-hidden backdrop-blur-sm", bgClass, colorClass);
	}

	return (
		<Popover onOpenChange={handleOpenChange} open={open}>
			<div
				className={cn(
					"transition-opacity duration-200",
					saved || alwaysVisible
						? "opacity-100"
						: "opacity-0 group-hover/card:opacity-100"
				)}
			>
				<PopoverTrigger
					aria-label={saved ? "Saved — manage folders" : "Save to library"}
					className={cn(
						"inline-flex items-center justify-center rounded-full transition-all",
						size === "md" ? "size-10" : "size-9",
						getTriggerColorClass(),
						loading && "cursor-wait opacity-70",
						className
					)}
					disabled={loading}
					onClick={(e) => e.stopPropagation()}
				>
					{ogImage && !alwaysVisible && (
						// biome-ignore lint/performance/noImgElement: decorative background blur effect
						// biome-ignore lint/correctness/useImageSize: decorative blur, dimensions not applicable
						<img
							alt=""
							aria-hidden
							className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right-bottom opacity-80 blur-sm saturate-[300%]"
							src={ogImage}
						/>
					)}
					{saved ? (
						<IconHeartFilled className={cn(iconSize, "relative")} />
					) : (
						<IconHeart className={cn(iconSize, "relative")} />
					)}
				</PopoverTrigger>
			</div>

			<PopoverContent
				align="start"
				className="w-64 rounded-xl p-0"
				onClick={(e) => e.stopPropagation()}
				side="bottom"
				sideOffset={6}
			>
				<div className="border-foreground/8 border-b px-3 py-2.5">
					<p className="font-medium text-foreground text-sm">
						{saved ? "Saved to library" : "Save to your library"}
					</p>
					<p className="mt-0.5 text-foreground/50 text-xs">
						{getSavePopoverDescription(saved, isPro, saveError)}
					</p>
				</div>

				{saved && isPro && (
					<>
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
										<IconFolder className="size-3.5 shrink-0 text-foreground/50" />
										<span className="flex-1 truncate text-foreground/80">
											{col.name}
										</span>
										{active && (
											<IconCheck className="size-3.5 shrink-0 text-primary" />
										)}
									</Button>
								);
							})}

							{newFolderMode && (
								<div className="flex items-center gap-1.5 px-2 py-1.5">
									<IconFolder className="size-3.5 shrink-0 text-foreground/40" />
									<Input
										className="h-7 flex-1 rounded-sm border-0 bg-foreground/8 text-sm placeholder:text-foreground/30 focus-visible:ring-1 focus-visible:ring-ring"
										disabled={creatingFolder || collectionUpdating}
										maxLength={100}
										onChange={(e) => setNewFolderName(e.target.value)}
										onKeyDown={(e) => {
											if (e.key === "Enter") {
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
											creatingFolder ||
											collectionUpdating ||
											!newFolderName.trim()
										}
										onClick={handleCreateFolder}
										size="icon-xs"
										variant="ghost"
									>
										<IconCheck className="size-3.5" />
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
										<IconX className="size-3.5" />
									</Button>
								</div>
							)}
						</div>

						<div className="border-foreground/8 border-t px-2 py-1.5">
							{!newFolderMode && (
								<Button
									className="flex h-auto w-full items-center justify-start gap-2 rounded px-2 py-1.5 text-left text-foreground/60 text-xs hover:text-foreground/80"
									onClick={() => setNewFolderMode(true)}
									variant="ghost"
								>
									<IconFolderPlus className="size-3.5 shrink-0" />
									New folder
								</Button>
							)}
							<Button
								className="flex h-auto w-full items-center justify-start gap-2 rounded px-2 py-1.5 text-left text-red-400 text-xs hover:bg-red-500/10 hover:text-red-500"
								onClick={handleUnsave}
								variant="ghost"
							>
								<IconX className="size-3.5 shrink-0" />
								Remove from library
							</Button>
						</div>
					</>
				)}
				{saved && !isPro && (
					<>
						<div className="px-3 py-3">
							<div className="mb-3 flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5">
								<IconSparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
								<p className="text-foreground/60 text-xs leading-relaxed">
									Organise your saves into folders. Your existing folder data is
									preserved — just upgrade to access it.
								</p>
							</div>
							<Link
								className={cn(
									buttonVariants({ variant: "default", size: "sm" }),
									"w-full"
								)}
								href="/pricing"
								onClick={() => setOpen(false)}
							>
								Upgrade to Pro
							</Link>
						</div>
						<div className="border-foreground/8 border-t px-2 py-1.5">
							<Button
								className="flex h-auto w-full items-center justify-start gap-2 rounded px-2 py-1.5 text-left text-red-400 text-xs hover:bg-red-500/10 hover:text-red-500"
								onClick={handleUnsave}
								variant="ghost"
							>
								<IconX className="size-3.5 shrink-0" />
								Remove from library
							</Button>
						</div>
					</>
				)}
				{!saved && (
					<div className="px-3 py-3">
						<p className="mb-3 text-foreground/60 text-xs leading-relaxed">
							{getSaveErrorMessage(saveError)}
						</p>
						{saveError !== "unavailable" && (
							<Link
								className={cn(
									buttonVariants({ variant: "default", size: "sm" }),
									"w-full"
								)}
								href={saveError === "limit" ? "/pricing" : "/login"}
								onClick={() => setOpen(false)}
							>
								{saveError === "limit" ? "Upgrade plan" : "Sign in"}
							</Link>
						)}
					</div>
				)}
			</PopoverContent>
		</Popover>
	);
}

function getSavePopoverDescription(
	saved: boolean,
	isPro: boolean,
	error: SaveFailure | null
): string {
	if (saved) {
		if (isPro) {
			return "Organise into folders";
		}
		return "Upgrade to organise into folders";
	}
	if (error === "limit") {
		return "Save limit reached";
	}
	if (error === "unavailable") {
		return "Could not save this item";
	}
	return "Sign in to keep this item";
}

function getSaveErrorMessage(error: SaveFailure | null): string {
	if (error === "limit") {
		return "Your plan has reached its save limit. Upgrade to save more items.";
	}
	if (error === "unavailable") {
		return "The save request failed. Close this panel and try again.";
	}
	return "Sign in to keep components and other entries in your library.";
}
