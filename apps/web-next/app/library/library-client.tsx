"use client";

import {
	IconFolder,
	IconFolderPlus,
	IconSparkles,
	IconX,
} from "@tabler/icons-react";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { useState } from "react";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	type ViewMode,
	ViewModeToggle,
} from "@/src/components/discovery";
import { PreviewProvider } from "@/src/components/entry-preview-dialog";
import { PageHeader } from "@/src/components/page-header";
import { createCollectionAction, deleteCollectionAction } from "./actions";
import type { CollectionItem, SavedEntry } from "./types";

function toDiscoveryEntry(save: SavedEntry): DiscoveryEntry {
	return {
		_id: save.entry._id,
		kind: save.entry.kind as DiscoveryEntry["kind"],
		slug: save.entry.slug,
		name: save.entry.name,
		tagline: save.entry.tagline,
		ogImage: save.entry.ogImage,
		pricing: save.entry.pricing as DiscoveryEntry["pricing"],
		categories: save.entry.categories,
		sponsored: save.entry.sponsored,
		featured: save.entry.featured,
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
		<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
			<h1 className="mb-3 font-medium text-2xl text-foreground">
				Your library
			</h1>
			<p className="mb-6 text-foreground/60 text-sm">
				Sign in to save tools, skills, and MCP servers to your personal library.
			</p>
			<Link className={buttonVariants({ variant: "default" })} href="/login">
				Sign in
			</Link>
		</div>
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
	const [newFolderMode, setNewFolderMode] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [creating, setCreating] = useState(false);

	const [viewMode, setViewMode] = useState<ViewMode>(() => {
		if (typeof window === "undefined") {
			return "grid";
		}
		return (localStorage.getItem("libraryViewMode") as ViewMode) ?? "grid";
	});

	const [centered, setCentered] = useState(() => {
		if (typeof window === "undefined") {
			return true;
		}
		const stored = localStorage.getItem("libraryCentered");
		return stored === null ? true : stored === "true";
	});

	const handleViewMode = (m: ViewMode) => {
		setViewMode(m);
		localStorage.setItem("libraryViewMode", m);
	};

	const handleCenteredToggle = () => {
		const next = !centered;
		setCentered(next);
		localStorage.setItem("libraryCentered", String(next));
	};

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
		await deleteCollectionAction(colId);
		setCollections((prev) => prev.filter((c) => c._id !== colId));
		if (activeCollection === colId) {
			setActiveCollection(null);
		}
	};

	const unsortedCount = saves.filter(
		(s) => s.collectionIds.length === 0
	).length;

	const discoveryItems = filteredSaves.map(toDiscoveryEntry);

	return (
		<div className={`px-4 pb-8 ${centered ? "mx-auto max-w-6xl" : "w-full"}`}>
			<PageHeader
				className="mb-6 pt-8"
				subtitle="Your saved tools, skills, and MCP servers."
				title="Library"
			/>

			{isPro ? (
				<div className="mb-6 flex flex-wrap items-center gap-1.5">
					<Button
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
							<div className="group/col relative" key={col._id}>
								<Button
									className={cn(
										"h-auto gap-1.5 rounded-full px-3 py-1 pr-7 text-xs",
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
									className="absolute top-1/2 right-1.5 -translate-y-1/2 text-foreground/30 opacity-0 transition-opacity hover:text-red-400 group-hover/col:opacity-100"
									onClick={() => handleDeleteCollection(col._id)}
									size="icon-xs"
									variant="ghost"
								>
									<IconX className="size-3" />
								</Button>
							</div>
						);
					})}

					{unsortedCount > 0 && (
						<Button
							className={cn(
								"h-auto gap-1.5 rounded-full px-3 py-1 text-xs",
								activeCollection === "__unsorted__"
									? "bg-foreground text-background hover:bg-foreground hover:text-background"
									: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground"
							)}
							onClick={() =>
								setActiveCollection(
									activeCollection === "__unsorted__" ? null : "__unsorted__"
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
								className="text-foreground/50 hover:text-foreground/80"
								disabled={creating || !newFolderName.trim()}
								onClick={handleCreateFolder}
								size="icon-xs"
								variant="ghost"
							>
								<IconFolderPlus className="size-3.5" />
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

			<ViewModeToggle
				centered={centered}
				mode={viewMode}
				onCenteredToggle={handleCenteredToggle}
				onChange={handleViewMode}
			/>

			{discoveryItems.length === 0 ? (
				<div className="py-16 text-center">
					<p className="mb-4 text-foreground/40 text-sm">
						{activeCollection === null
							? "Nothing saved yet."
							: "No saves in this folder."}
					</p>
					{activeCollection === null && (
						<Link
							className="text-primary text-sm hover:underline"
							href="/tools"
						>
							Browse the catalog
						</Link>
					)}
				</div>
			) : (
				<DiscoveryRow
					items={discoveryItems}
					title="Saved"
					viewMode={viewMode}
				/>
			)}
		</div>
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
		<PreviewProvider>
			<LibraryContent
				initialCollections={initialCollections}
				isPro={isPro}
				saves={saves}
			/>
		</PreviewProvider>
	);
}
