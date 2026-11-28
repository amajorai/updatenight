"use client";

import {
	IconBookmark,
	IconFolder,
	IconFolderPlus,
	IconSparkles,
	IconX,
} from "@tabler/icons-react";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useState } from "react";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { createCollectionAction, deleteCollectionAction } from "./actions";
import type { CollectionItem, SavedEntry } from "./types";

function toDiscoveryEntry(save: SavedEntry): DiscoveryEntry {
	return {
		_id: save.entry._id,
		kind: save.entry.kind,
		slug: save.entry.slug,
		name: save.entry.name,
		tagline: save.entry.tagline,
		ogImage: save.entry.ogImage,
		pricing: save.entry.pricing as DiscoveryEntry["pricing"],
		categories: save.entry.categories,
		sponsored: save.entry.sponsored,
		featured: save.entry.featured,
		componentLibrarySlug: save.entry.componentLibrarySlug,
		componentPreview: save.entry.componentPreview,
		componentSlug: save.entry.componentSlug,
	};
}

interface Props {
	authenticated: boolean;
	initialCollections: CollectionItem[];
	isPro: boolean;
	saves: SavedEntry[];
}

function LibraryUnauthenticated() {
	return (
		<PageShell width="narrow">
			<PageHeader className="mb-8" title="Saved" />
			<EmptyState
				action={
					<Link className={buttonVariants({ size: "sm" })} href="/login">
						Sign in
					</Link>
				}
				description="Sign in to save tools, skills, MCP servers and component pages in one place."
				icon={<IconBookmark aria-hidden="true" className="size-5" />}
				title="Nothing saved here yet"
			/>
		</PageShell>
	);
}

function LibraryEmpty({ inFolder }: { inFolder: boolean }) {
	if (inFolder) {
		return (
			<EmptyState
				description="Move saves into this folder from the save button on any entry."
				icon={<IconFolder aria-hidden="true" className="size-5" />}
				title="No saves in this folder"
			/>
		);
	}
	return (
		<EmptyState
			action={
				<Link
					className={buttonVariants({ size: "sm", variant: "secondary" })}
					href="/tools"
				>
					Browse the catalog
				</Link>
			}
			description="Save tools, skills and MCP servers with the bookmark button to find them here."
			icon={<IconBookmark aria-hidden="true" className="size-5" />}
			title="Nothing saved yet"
		/>
	);
}

interface ContentProps {
	initialCollections: CollectionItem[];
	isPro: boolean;
	saves: SavedEntry[];
}

function LibraryContent({ saves, initialCollections, isPro }: ContentProps) {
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
					<PageHeader
						className="mb-6 pt-8"
						subtitle="Your saved tools, skills, MCP servers, and component pages."
						title="Saved"
					/>

					{isPro ? (
						<div className="mb-6 flex flex-wrap items-center gap-1.5">
							<Button
								aria-pressed={activeCollection === null}
								className={cn(
									"h-auto gap-1.5 rounded-full px-3 py-1 text-xs",
									activeCollection === null
										? "bg-foreground text-background hover:bg-foreground hover:text-background"
										: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground"
								)}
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
											className={cn(
												"h-auto gap-1.5 rounded-full px-3 py-1 text-xs",
												activeCollection === col._id
													? "bg-foreground text-background hover:bg-foreground hover:text-background"
													: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground"
											)}
											onClick={() =>
												setActiveCollection(
													activeCollection === col._id ? null : col._id
												)
											}
											variant="ghost"
										>
											<IconFolder className="size-3 shrink-0" />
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
											<IconX className="size-3" />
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
									className={cn(
										"h-auto gap-1.5 rounded-full px-3 py-1 text-xs",
										activeCollection === "__unsorted__"
											? "bg-foreground text-background hover:bg-foreground hover:text-background"
											: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground"
									)}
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
										className="h-7 rounded-full border border-foreground/20 bg-foreground/5 px-3 text-xs placeholder:text-foreground/30 focus-visible:border-foreground/40"
										disabled={creating}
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
										<IconFolderPlus className="size-3.5" />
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
										<IconX className="size-3.5" />
									</Button>
								</div>
							) : (
								<Button
									className="h-auto gap-1 rounded-full px-3 py-1 text-foreground/40 text-xs hover:bg-foreground/8 hover:text-foreground/60"
									onClick={() => setNewFolderMode(true)}
									variant="ghost"
								>
									<IconFolderPlus className="size-3" />
									New folder
								</Button>
							)}
						</div>
					) : (
						<div className="mb-6 flex items-center justify-between rounded-lg border border-border bg-muted/50 px-4 py-3">
							<div className="flex items-center gap-2.5">
								<IconSparkles className="size-4 shrink-0 text-primary" />
								<p className="text-foreground/70 text-sm">
									Organise your library into folders with a Pro plan.
								</p>
							</div>
							<Link
								className={cn(
									buttonVariants({ variant: "default", size: "sm" }),
									"shrink-0"
								)}
								href="/pricing"
							>
								Upgrade
							</Link>
						</div>
					)}

					{discoveryItems.length === 0 ? (
						<LibraryEmpty inFolder={activeCollection !== null} />
					) : (
						<DiscoveryRow
							items={discoveryItems}
							title="Saved"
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
}: Props) {
	if (!authenticated) {
		return <LibraryUnauthenticated />;
	}
	return (
		<LibraryContent
			initialCollections={initialCollections}
			isPro={isPro}
			saves={saves}
		/>
	);
}
