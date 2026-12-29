import {
	createCollection,
	fetchSaveStatus,
	listCollections,
	toggleSave,
	updateSaveCollections,
} from "@/lib/save-actions";
import { BookmarkIcon, CheckIcon, FolderIcon, FolderPlusIcon, SparklesIcon, XIcon } from "lucide-react";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { PopoverDrawer, PopoverDrawerContent, PopoverDrawerTrigger } from "@updatenight/ui/components/popover-drawer";
import { cn } from "@updatenight/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";

type CollectionItem = { _id: string; name: string };

interface SavePopoverProps {
	alwaysVisible?: boolean;
	className?: string;
	entryId: string;
	initialCollectionIds?: string[];
	initialSaveId?: string | null;
	initialSaved?: boolean;
	isPro?: boolean;
	/** What is saved, for the button's label: "Save Decepticon". */
	name: string;
	ogImage?: string;
	size?: "sm" | "md";
}

export function SavePopover({
	entryId,
	initialSaved,
	initialSaveId,
	initialCollectionIds,
	alwaysVisible = false,
	className,
	isPro = false,
	name,
	ogImage,
	size = "sm",
}: SavePopoverProps) {
	const [open, setOpen] = useState(false);
	const [saved, setSaved] = useState(initialSaved ?? false);
	const [saveId, setSaveId] = useState<string | null>(initialSaveId ?? null);
	const [collectionIds, setCollectionIds] = useState<string[]>(initialCollectionIds ?? []);
	const [collections, setCollections] = useState<CollectionItem[]>([]);
	const [statusLoaded, setStatusLoaded] = useState(initialSaved !== undefined);
	const [loading, setLoading] = useState(false);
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
			setNewFolderMode(false);
			setNewFolderName("");
			return;
		}

		if (!saved) {
			// Optimistically fill the bookmark immediately
			setSaved(true);
			setLoading(true);
			try {
				const [saveResult, colsResult] = await Promise.all([
					toggleSave({ data: { entryId, action: "save", collectionIds: [] } }),
					listCollections(),
				]);
				setSaved(saveResult.saved);
				setSaveId(saveResult.saveId);
				setCollectionIds(saveResult.collectionIds);
				setStatusLoaded(true);
				setCollections(colsResult.collections);
			} catch {
				setSaved(false);
			} finally {
				setLoading(false);
			}
		} else {
			// Already saved: open immediately, load data in background
			setOpen(true);
			const [statusResult, colsResult] = await Promise.all([
				statusLoaded
					? Promise.resolve({ saved, saveId, collectionIds })
					: fetchSaveStatus({ data: { entryId } }),
				listCollections(),
			]);
			if (!statusLoaded) {
				setSaved(statusResult.saved);
				setSaveId(statusResult.saveId);
				setCollectionIds(statusResult.collectionIds);
				setStatusLoaded(true);
			}
			setCollections(colsResult.collections);
			return;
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
			await toggleSave({
				data: { entryId, action: "unsave", saveId: prevSaveId ?? undefined },
			});
		} catch {
			setSaved(true);
			setSaveId(prevSaveId);
		}
	};

	const handleToggleCollection = async (colId: string) => {
		if (!saved || !saveId) return;
		const next = collectionIds.includes(colId)
			? collectionIds.filter((id) => id !== colId)
			: [...collectionIds, colId];
		setCollectionIds(next);
		await updateSaveCollections({ data: { saveId, collectionIds: next } });
	};

	const handleCreateFolder = async () => {
		const folderName = newFolderName.trim();
		if (!folderName) return;
		setCreatingFolder(true);
		const result = await createCollection({ data: { name: folderName } });
		if (result.collection) {
			setCollections((prev) => [result.collection as CollectionItem, ...prev]);
			if (saved && saveId) {
				const next = [...collectionIds, result.collection._id];
				setCollectionIds(next);
				await updateSaveCollections({ data: { saveId, collectionIds: next } });
			}
		}
		setNewFolderName("");
		setNewFolderMode(false);
		setCreatingFolder(false);
	};

	const iconSize = size === "md" ? "size-5" : "size-5";

	return (
		<PopoverDrawer onOpenChange={handleOpenChange} open={open}>
			{/* Always visible when saved; hidden until card hover when not saved */}
			<div className={cn(
				"transition-opacity duration-200",
				saved || alwaysVisible ? "opacity-100" : "opacity-0 group-hover/card:opacity-100",
			)}>
			<PopoverDrawerTrigger
				aria-label={saved ? `${name} saved, open options` : `Save ${name}`}
				className={cn(
					"inline-flex items-center justify-center rounded-full transition-all",
					size === "md" ? "size-10" : "size-9",
					"pointer-coarse:size-11",
					alwaysVisible
						? saved
							? "text-foreground"
							: "text-muted-foreground hover:text-foreground"
						: cn(
							"relative overflow-hidden backdrop-blur-sm",
							ogImage ? "bg-black/25 hover:bg-black/40" : "bg-black/50 hover:bg-black/70",
							saved ? "text-white" : "text-white/80 hover:text-white",
						),
					loading && "cursor-wait opacity-70",
					className,
				)}
				disabled={loading}
				onClick={(e) => e.stopPropagation()}
			>
				{ogImage && !alwaysVisible && (
					<img
						alt=""
						aria-hidden
						className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right-bottom blur-sm saturate-[300%] opacity-80"
						src={ogImage}
					/>
				)}
				<BookmarkIcon
					className={cn(iconSize, "relative")}
					fill={saved ? "currentColor" : "none"}
				/>
			</PopoverDrawerTrigger>
			</div>

			<PopoverDrawerContent
				align="start"
				aria-label="Added to Saved"
				className="w-64 rounded-xl p-0"
				// On phones the rows bring their own padding and lines.
				drawerClassName="gap-0 px-2"
				onClick={(e) => e.stopPropagation()}
				side="bottom"
				sideOffset={6}
			>
				<div className="border-b border-foreground/8 px-3 py-2.5">
					<p className="font-medium text-sm text-foreground">
						Added to Saved
					</p>
					<p className="mt-0.5 text-foreground/50 text-xs">
						{isPro ? "Organise into folders" : "Upgrade to organise into folders"}
					</p>
				</div>

				{isPro ? (
					<>
						<div className="max-h-52 overflow-y-auto py-1">
							{collections.length === 0 && !newFolderMode && (
								<p className="px-3 py-3 text-center text-foreground/40 text-xs">
									No folders yet
								</p>
							)}
							{collections.map((col) => {
								const active = collectionIds.includes(col._id);
								return (
									<Button
										variant="ghost"
										className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm h-auto justify-start rounded-none"
										key={col._id}
										onClick={() => handleToggleCollection(col._id)}
									>
										<FolderIcon className="size-3.5 shrink-0 text-foreground/50" />
										<span className="flex-1 truncate text-foreground/80">{col.name}</span>
										{active && (
											<CheckIcon className="size-3.5 shrink-0 text-primary" />
										)}
									</Button>
								);
							})}

							{newFolderMode && (
								<div className="flex items-center gap-1.5 px-2 py-1.5">
									<FolderIcon className="size-3.5 shrink-0 text-foreground/40" />
									<Input
										ref={newFolderInputRef}
										className="h-7 flex-1 rounded-sm border-0 bg-foreground/8 text-sm placeholder:text-foreground/30 focus-visible:ring-1 focus-visible:ring-ring"
										disabled={creatingFolder}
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
										value={newFolderName}
									/>
									<Button
										variant="ghost"
										size="icon-xs"
										className="text-foreground/50 hover:text-foreground/80"
										disabled={creatingFolder || !newFolderName.trim()}
										onClick={handleCreateFolder}
									>
										<CheckIcon className="size-3.5" />
									</Button>
									<Button
										variant="ghost"
										size="icon-xs"
										className="text-foreground/50 hover:text-foreground/80"
										onClick={() => {
											setNewFolderMode(false);
											setNewFolderName("");
										}}
									>
										<XIcon className="size-3.5" />
									</Button>
								</div>
							)}
						</div>

						<div className="border-t border-foreground/8 px-2 py-1.5">
							{!newFolderMode && (
								<Button
									variant="ghost"
									className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-foreground/60 text-xs h-auto justify-start hover:text-foreground/80"
									onClick={() => setNewFolderMode(true)}
								>
									<FolderPlusIcon className="size-3.5 shrink-0" />
									New folder
								</Button>
							)}
							<Button
								variant="ghost"
								className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-red-400 text-xs h-auto justify-start hover:bg-red-500/10 hover:text-red-500"
								onClick={handleUnsave}
							>
								<XIcon className="size-3.5 shrink-0" />
								Remove from Saved
							</Button>
						</div>
					</>
				) : (
					<>
						<div className="px-3 py-3">
							<div className="mb-3 flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5">
								<SparklesIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
								<p className="text-foreground/60 text-xs leading-relaxed">
									Organise your saves into folders. Your existing folder data is preserved — just upgrade to access it.
								</p>
							</div>
							<Link
								className={cn(buttonVariants({ variant: "default", size: "sm" }), "w-full")}
								to="/pricing"
								onClick={() => setOpen(false)}
							>
								Upgrade to Pro
							</Link>
						</div>
						<div className="border-t border-foreground/8 px-2 py-1.5">
							<Button
								variant="ghost"
								className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-red-400 text-xs h-auto justify-start hover:bg-red-500/10 hover:text-red-500"
								onClick={handleUnsave}
							>
								<XIcon className="size-3.5 shrink-0" />
								Remove from Saved
							</Button>
						</div>
					</>
				)}
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
