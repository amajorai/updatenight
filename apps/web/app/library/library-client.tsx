"use client";

import type { SavedItemsPage } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { Bookmark, Folder, FolderPlus, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import { ErrorState } from "@/src/components/error-state";
import {
	PRIMARY_ACTION,
	pillClass,
} from "@/src/components/gallery/gallery-classes";
import { ListPlace } from "@/src/components/list-place";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { NewFolderProblem } from "@/src/components/save-popover-folders";
import { SignInLink } from "@/src/components/sign-in-link";
import { entryGithub, entryOwnLogo } from "@/src/lib/catalog-entry";
import { placeName } from "@/src/lib/names";
import { createCollectionAction, deleteCollectionAction } from "./actions";
import { chosenFolder, folderHref, UNSORTED } from "./folder-address";
import { pagesIn, withoutFolder, withoutPage } from "./folder-counts";
import { LibraryItemsSection, useSavedItems } from "./library-items";
import { LibraryPagesSection } from "./library-pages";
import type {
	CollectionItem,
	LibraryPages,
	PageCounts,
	SavedEntry,
} from "./types";

function toDiscoveryEntry(save: SavedEntry): DiscoveryEntry {
	return {
		_id: save.entry._id,
		kind: save.entry.kind,
		slug: save.entry.slug,
		name: save.entry.name,
		tagline: save.entry.tagline,
		ogImage: save.entry.ogImage,
		logo: entryOwnLogo(save.entry),
		github: entryGithub(save.entry),
		pricing: save.entry.pricing as DiscoveryEntry["pricing"],
		categories: save.entry.categories,
		sponsored: save.entry.sponsored,
		featured: save.entry.featured,
		componentLibrarySlug: save.entry.componentLibrarySlug,
		componentPreview: save.entry.componentPreview,
		componentSlug: save.entry.componentSlug,
		brand: save.entry.brand ?? null,
	};
}

/** A folder filter: a gallery pill that keeps its colour on hover. */
function chipClass(on: boolean): string {
	return pillClass(
		on,
		cn("h-8 px-3.5", on && "hover:bg-foreground hover:text-background")
	);
}

interface Props {
	authenticated: boolean;
	initialCollections: CollectionItem[];
	/** The saved posts and stories, null when they did not load. */
	items: SavedItemsPage | null;
	/** How many of those pages each folder holds. */
	pageCounts: PageCounts;
	/** The pages of the browser extension, null when they did not load. */
	pages: LibraryPages | null;
	/** Null when the saves did not load. */
	saves: SavedEntry[] | null;
}

function LibraryUnauthenticated() {
	return (
		<PageShell width="narrow">
			<PageHeader className="mb-8" title={placeName("/library")} />
			<EmptyState
				action={<SignInLink className={PRIMARY_ACTION} />}
				className="bg-frame"
				description="Sign in to keep tools, skills, posts and news stories in one place."
				icon={<Bookmark aria-hidden="true" className="size-5" />}
				title="Nothing saved here yet"
			/>
		</PageShell>
	);
}

function LibraryEmpty({
	inFolder,
	hasPages,
}: {
	/** Whether saved pages or posts are listed above. */
	hasPages: boolean;
	inFolder: boolean;
}) {
	if (inFolder) {
		return (
			<EmptyState
				className="bg-frame"
				description="Move saves into this folder from the save button on any entry."
				icon={<Folder aria-hidden="true" className="size-5" />}
				title={
					hasPages
						? "No directory saves in this folder"
						: "No saves in this folder"
				}
			/>
		);
	}
	return (
		<EmptyState
			action={
				<Link className={PRIMARY_ACTION} href="/directory">
					Browse the catalog
				</Link>
			}
			className="bg-frame"
			description="Save tools, skills, posts and stories with the bookmark button to find them here."
			icon={<Bookmark aria-hidden="true" className="size-5" />}
			title={hasPages ? "No directory saves yet" : "Nothing saved yet"}
		/>
	);
}

/** The saves did not load: never the text of an empty list. */
function LibraryFailed() {
	return (
		<PageShell width="narrow">
			<PageHeader className="mb-8" title={placeName("/library")} />
			<ErrorState
				description="We could not load what you saved. It is still there. Try again in a moment."
				title="Your saves did not load"
			/>
		</PageShell>
	);
}

type ContentProps = Omit<Props, "authenticated" | "saves"> & {
	saves: SavedEntry[];
};

function LibraryContent({
	saves,
	initialCollections,
	items,
	pageCounts: initialCounts,
	pages,
}: ContentProps) {
	const savedItems = useSavedItems(items);
	const hasPages = pages !== null && pages.items.length > 0;
	const { confirm, dialog } = useConfirm();
	const [collections, setCollections] =
		useState<CollectionItem[]>(initialCollections);
	const [pageCounts, setPageCounts] = useState(initialCounts);
	const [deletedFolders, setDeletedFolders] = useState(0);
	const params = useSearchParams();
	const [collectionError, setCollectionError] = useState<string | null>(null);
	const [deletingCollectionId, setDeletingCollectionId] = useState<
		string | null
	>(null);
	const [newFolderMode, setNewFolderMode] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [creating, setCreating] = useState(false);
	const [createError, setCreateError] = useState<
		"limit" | "unavailable" | null
	>(null);

	// A folder made in the panel of a card comes with the page's new data.
	useEffect(() => {
		setCollections(initialCollections);
	}, [initialCollections]);
	useEffect(() => {
		setPageCounts(initialCounts);
	}, [initialCounts]);

	// A save can still name a folder that was deleted a moment ago.
	const unsortedSaves = saves.filter(
		(s) => !collections.some((col) => s.collectionIds.includes(col._id))
	);
	const unsortedCount = unsortedSaves.length + pagesIn(pageCounts, UNSORTED);
	// The folder is in the address, so Back and Forward keep it.
	const activeCollection = chosenFolder(params, collections, unsortedCount);
	const setActiveCollection = (folder: string | null) => {
		window.history.replaceState(null, "", folderHref(folder));
	};
	let filteredSaves = saves;
	if (activeCollection === UNSORTED) {
		filteredSaves = unsortedSaves;
	} else if (activeCollection !== null) {
		filteredSaves = saves.filter((s) =>
			s.collectionIds.includes(activeCollection)
		);
	}

	const leaveNewFolder = () => {
		setNewFolderName("");
		setNewFolderMode(false);
		setCreateError(null);
	};

	const handleCreateFolder = async () => {
		const name = newFolderName.trim();
		if (!name || creating) {
			return;
		}
		setCreating(true);
		setCreateError(null);
		const result = await createCollectionAction(name).catch(() => null);
		if (result?.collection) {
			const { collection } = result;
			setCollections((prev) => [
				collection,
				...prev.filter((c) => c._id !== collection._id),
			]);
			leaveNewFolder();
		} else {
			// The name stays, to try again.
			setCreateError(result?.error ?? "unavailable");
		}
		setCreating(false);
	};

	const handleDeleteCollection = async ({
		_id: colId,
		name,
	}: CollectionItem) => {
		if (deletingCollectionId) {
			return;
		}
		const confirmed = await confirm({
			title: "Delete this folder?",
			description: `"${name}" is deleted for good. Everything in it stays in Saved.`,
			actionLabel: "Delete folder",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setDeletingCollectionId(colId);
		setCollectionError(null);
		try {
			const result = await deleteCollectionAction(colId);
			if (!result.ok) {
				setCollectionError("Could not delete this folder. Try again.");
				return;
			}
			setCollections((prev) => prev.filter((c) => c._id !== colId));
			setPageCounts((prev) => withoutFolder(prev, colId));
			setDeletedFolders((count) => count + 1);
			if (activeCollection === colId) {
				setActiveCollection(null);
			}
		} catch {
			setCollectionError("Could not delete this folder. Try again.");
		} finally {
			setDeletingCollectionId(null);
		}
	};

	const discoveryItems = filteredSaves.map(toDiscoveryEntry);
	// Pages, posts or stories are listed above the tools and skills.
	const hasOthers = hasPages || savedItems.total > 0;
	const listTitle = hasOthers ? "Saved from the directory" : "Saved";

	return (
		<DiscoveryShell defaultCentered defaultMode="grid" storageKey="library">
			{({ viewMode }) => (
				<>
					<PageHeader className="mb-6" title={placeName("/library")} />

					{hasPages ? (
						<LibraryPagesSection
							deletedFolders={deletedFolders}
							folder={activeCollection}
							initial={pages}
							onDeleted={(page) =>
								setPageCounts((prev) =>
									withoutPage(prev, page.folder?._id ?? null)
								)
							}
						/>
					) : null}
					{pages === null ? (
						<div className="mb-10">
							<ErrorState
								description="We could not load the pages you saved with the browser extension. Try again in a moment."
								title="Saved pages did not load"
							/>
						</div>
					) : null}
					{activeCollection === null && (
						<LibraryItemsSection saved={savedItems} />
					)}
					<ListPlace key={activeCollection} />

					<div className="mb-6 flex flex-wrap items-center gap-1.5">
						<Button
							aria-pressed={activeCollection === null}
							className={chipClass(activeCollection === null)}
							onClick={() => setActiveCollection(null)}
							variant="ghost"
						>
							All
							<span className="opacity-60">
								{saves.length + pagesIn(pageCounts, null) + savedItems.total}
							</span>
						</Button>

						{collections.map((col) => {
							const count =
								saves.filter((s) => s.collectionIds.includes(col._id)).length +
								pagesIn(pageCounts, col._id);
							return (
								<div className="inline-flex items-center gap-0.5" key={col._id}>
									<Button
										aria-pressed={activeCollection === col._id}
										className={chipClass(activeCollection === col._id)}
										onClick={() =>
											setActiveCollection(
												activeCollection === col._id ? null : col._id
											)
										}
										variant="ghost"
									>
										<Folder className="size-3 shrink-0" />
										{col.name}
										<span className="opacity-60">{count}</span>
									</Button>
									<Button
										aria-label={`Delete ${col.name}`}
										className="rounded-full text-foreground/60 hover:text-destructive"
										disabled={deletingCollectionId !== null}
										onClick={() => handleDeleteCollection(col)}
										size="icon-xs"
										variant="ghost"
									>
										<X className="size-3" />
									</Button>
								</div>
							);
						})}
						{collectionError && (
							<p className="basis-full text-destructive text-xs" role="alert">
								{collectionError}
							</p>
						)}

						{unsortedCount > 0 && (
							<Button
								aria-pressed={activeCollection === UNSORTED}
								className={chipClass(activeCollection === UNSORTED)}
								onClick={() =>
									setActiveCollection(
										activeCollection === UNSORTED ? null : UNSORTED
									)
								}
								variant="ghost"
							>
								Unsorted
								<span className="opacity-60">{unsortedCount}</span>
							</Button>
						)}

						{newFolderMode ? (
							<div className="flex items-center gap-1">
								<Input
									aria-label="Folder name"
									autoFocus
									className="h-9 rounded-full border-0 bg-frame px-4 text-[13.5px] placeholder:text-foreground/60"
									disabled={creating}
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
											leaveNewFolder();
										}
									}}
									placeholder="Folder name"
									value={newFolderName}
								/>
								<Button
									aria-label="Create folder"
									className="text-foreground/60 hover:text-foreground/80"
									disabled={creating || !newFolderName.trim()}
									onClick={handleCreateFolder}
									size="icon-xs"
									variant="ghost"
								>
									<FolderPlus className="size-3.5" />
								</Button>
								<Button
									aria-label="Cancel folder creation"
									className="text-foreground/60 hover:text-foreground/80"
									onClick={leaveNewFolder}
									size="icon-xs"
									variant="ghost"
								>
									<X className="size-3.5" />
								</Button>
							</div>
						) : (
							<Button
								className={chipClass(false)}
								onClick={() => setNewFolderMode(true)}
								variant="ghost"
							>
								<FolderPlus className="size-3" />
								New folder
							</Button>
						)}
						{createError && (
							<div className="basis-full">
								<NewFolderProblem limit={createError === "limit"} />
							</div>
						)}
					</div>

					{discoveryItems.length === 0 ? (
						<LibraryEmpty
							hasPages={
								activeCollection === null
									? hasOthers
									: hasPages && pagesIn(pageCounts, activeCollection) > 0
							}
							inFolder={activeCollection !== null}
						/>
					) : (
						<DiscoveryRow
							items={discoveryItems}
							title={listTitle}
							viewMode={viewMode}
						/>
					)}
					{dialog}
				</>
			)}
		</DiscoveryShell>
	);
}

export function LibraryClient({ authenticated, saves, ...content }: Props) {
	if (!authenticated) {
		return <LibraryUnauthenticated />;
	}
	if (saves === null) {
		return <LibraryFailed />;
	}
	return <LibraryContent {...content} saves={saves} />;
}
