"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { Bookmark, Folder, FolderPlus, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import {
	PRIMARY_ACTION,
	pillClass,
} from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { entryGithub, entryOwnLogo } from "@/src/lib/catalog-entry";
import { placeName } from "@/src/lib/names";
import { createCollectionAction, deleteCollectionAction } from "./actions";
import { LibraryPagesSection } from "./library-pages";
import type { CollectionItem, LibraryPages, SavedEntry } from "./types";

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
	isPro: boolean;
	pages: LibraryPages;
	saves: SavedEntry[];
}

function LibraryUnauthenticated() {
	return (
		<PageShell width="narrow">
			<PageHeader className="mb-8" title={placeName("/library")} />
			<EmptyState
				action={
					<Link className={PRIMARY_ACTION} href="/login">
						Sign in
					</Link>
				}
				className="bg-frame"
				description="Sign in to save tools, skills, MCP servers and component pages in one place."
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
	hasPages: boolean;
	inFolder: boolean;
}) {
	if (inFolder) {
		return (
			<EmptyState
				className="bg-frame"
				description="Move saves into this folder from the save button on any entry."
				icon={<Folder aria-hidden="true" className="size-5" />}
				title="No saves in this folder"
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
			description="Save tools, skills and MCP servers with the bookmark button to find them here."
			icon={<Bookmark aria-hidden="true" className="size-5" />}
			title={hasPages ? "No directory saves yet" : "Nothing saved yet"}
		/>
	);
}

interface ContentProps {
	initialCollections: CollectionItem[];
	isPro: boolean;
	pages: LibraryPages;
	saves: SavedEntry[];
}

function LibraryContent({
	saves,
	initialCollections,
	isPro,
	pages,
}: ContentProps) {
	const hasPages = pages.items.length > 0;
	const [collections, setCollections] =
		useState<CollectionItem[]>(initialCollections);
	const [activeCollection, setActiveCollection] = useState<string | null>(null);
	const [collectionError, setCollectionError] = useState<string | null>(null);
	const [deletingCollectionId, setDeletingCollectionId] = useState<
		string | null
	>(null);
	const [newFolderMode, setNewFolderMode] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [creating, setCreating] = useState(false);

	let filteredSaves = saves;
	if (isPro) {
		if (activeCollection === null) {
			filteredSaves = saves;
		} else if (activeCollection === "__unsorted__") {
			filteredSaves = saves.filter((s) => s.collectionIds.length === 0);
		} else {
			filteredSaves = saves.filter((s) =>
				s.collectionIds.includes(activeCollection)
			);
		}
	}

	const handleCreateFolder = async () => {
		const name = newFolderName.trim();
		if (!name) {
			return;
		}
		setCreating(true);
		const col = await createCollectionAction(name);
		if (col) {
			setCollections((prev) => [col, ...prev]);
		}
		setNewFolderName("");
		setNewFolderMode(false);
		setCreating(false);
	};

	const handleDeleteCollection = async (colId: string) => {
		if (deletingCollectionId) {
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
			if (activeCollection === colId) {
				setActiveCollection(null);
			}
		} catch {
			setCollectionError("Could not delete this folder. Try again.");
		} finally {
			setDeletingCollectionId(null);
		}
	};

	const unsortedCount = saves.filter(
		(s) => s.collectionIds.length === 0
	).length;

	const discoveryItems = filteredSaves.map(toDiscoveryEntry);

	return (
		<DiscoveryShell defaultCentered defaultMode="grid" storageKey="library">
			{({ viewMode }) => (
				<>
					<PageHeader className="mb-6" title={placeName("/library")} />

					{hasPages ? <LibraryPagesSection initial={pages} /> : null}

					{isPro ? (
						<div className="mb-6 flex flex-wrap items-center gap-1.5">
							<Button
								aria-pressed={activeCollection === null}
								className={chipClass(activeCollection === null)}
								onClick={() => setActiveCollection(null)}
								variant="ghost"
							>
								All
								<span className="opacity-60">{saves.length}</span>
							</Button>

							{collections.map((col) => {
								const count = saves.filter((s) =>
									s.collectionIds.includes(col._id)
								).length;
								return (
									<div
										className="inline-flex items-center gap-0.5"
										key={col._id}
									>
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
											className="rounded-full text-foreground/30 hover:text-red-400"
											disabled={deletingCollectionId !== null}
											onClick={() => handleDeleteCollection(col._id)}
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
									aria-pressed={activeCollection === "__unsorted__"}
									className={chipClass(activeCollection === "__unsorted__")}
									onClick={() =>
										setActiveCollection(
											activeCollection === "__unsorted__"
												? null
												: "__unsorted__"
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
										autoFocus
										className="h-9 rounded-full border-0 bg-frame px-4 text-[13.5px] placeholder:text-foreground/40"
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
												setNewFolderMode(false);
												setNewFolderName("");
											}
										}}
										placeholder="Folder name"
										value={newFolderName}
									/>
									<Button
										aria-label="Create folder"
										className="text-foreground/50 hover:text-foreground/80"
										disabled={creating || !newFolderName.trim()}
										onClick={handleCreateFolder}
										size="icon-xs"
										variant="ghost"
									>
										<FolderPlus className="size-3.5" />
									</Button>
									<Button
										aria-label="Cancel folder creation"
										className="text-foreground/50 hover:text-foreground/80"
										onClick={() => {
											setNewFolderMode(false);
											setNewFolderName("");
										}}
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
						</div>
					) : (
						<div className="mb-8 flex items-center justify-between gap-4 rounded-2xl bg-frame px-5 py-4">
							<div className="flex items-center gap-2.5">
								<Sparkles className="size-4 shrink-0 text-foreground/50" />
								<p className="text-[14px] text-foreground/70">
									Organise your library into folders with a Pro plan.
								</p>
							</div>
							<Link className={PRIMARY_ACTION} href="/pricing">
								Upgrade
							</Link>
						</div>
					)}

					{discoveryItems.length === 0 ? (
						<LibraryEmpty
							hasPages={hasPages}
							inFolder={activeCollection !== null}
						/>
					) : (
						<DiscoveryRow
							items={discoveryItems}
							title={hasPages ? "Saved from the directory" : "Saved"}
							viewMode={viewMode}
						/>
					)}
				</>
			)}
		</DiscoveryShell>
	);
}

export function LibraryClient({
	authenticated,
	saves,
	initialCollections,
	isPro,
	pages,
}: Props) {
	if (!authenticated) {
		return <LibraryUnauthenticated />;
	}
	return (
		<LibraryContent
			initialCollections={initialCollections}
			isPro={isPro}
			pages={pages}
			saves={saves}
		/>
	);
}
