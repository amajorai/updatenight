import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { SavePopover } from "@/components/save-popover";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { authMiddleware } from "@/middleware/auth";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { deleteCollection, createCollection } from "@/lib/save-actions";
import { IconFolder, IconFolderPlus, IconSparkles, IconX } from "@tabler/icons-react";
import { cn } from "@updatenight/ui/lib/utils";
import { DiscoveryRow, ViewModeToggle } from "@/components/discovery";
import type { DiscoveryEntry, ViewMode } from "@/components/discovery";
import { PreviewProvider } from "@/components/entry-preview-dialog";

type SavedEntry = {
	_id: string;
	note?: string;
	tags: string[];
	collectionIds: string[];
	createdAt: string;
	entry: {
		_id: string;
		kind: string;
		slug: string;
		name: string;
		tagline: string;
		ogImage?: string;
		pricing: string;
		categories: string[];
		sponsored: boolean;
		featured: boolean;
	};
};

type CollectionItem = { _id: string; name: string };

const VIEW_MODES: readonly ViewMode[] = ["carousel", "grid", "list", "masonry"];

function isViewMode(value: string | null): value is ViewMode {
	return value !== null && VIEW_MODES.some((mode) => mode === value);
}

const fetchLibrary = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		if (!context.session) {
			return {
				saves: [] as SavedEntry[],
				collections: [] as CollectionItem[],
				authenticated: false,
				isPro: false,
			};
		}
		try {
			const { connectMongo, Save, Collection, Subscription } = await import("@updatenight/db");
			await connectMongo();
			const userId = context.session.user.id;
			const [rawSaves, rawCollections, sub] = await Promise.all([
				Save.find({ userId, organizationId: null })
					.populate("entryId")
					.sort({ createdAt: -1 })
					.lean(),
				Collection.find({ userId })
					.sort({ createdAt: -1 })
					.lean(),
				Subscription.findOne({ userId }).lean(),
			]);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const saves = rawSaves as any[];
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const collections = rawCollections as any[];
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const subDoc = sub as any;
			const isPro = subDoc?.status === "active" && subDoc?.tier !== "free";
			return {
				saves: saves.map((s) => {
					const entry = s.entryId as {
						_id: { toString(): string };
						kind: string;
						slug: string;
						name: string;
						tagline: string;
						ogImage?: string;
						pricing: string;
						categories: string[];
						sponsored: boolean;
						featured: boolean;
					};
					return {
						_id: s._id.toString(),
						note: s.note,
						tags: s.tags,
						collectionIds: (s.collectionIds ?? []).map((id: { toString(): string }) => id.toString()) as string[],
						createdAt: s.createdAt.toISOString(),
						entry: {
							_id: entry._id.toString(),
							kind: entry.kind,
							slug: entry.slug,
							name: entry.name,
							tagline: entry.tagline,
							ogImage: entry.ogImage,
							pricing: entry.pricing ?? "free",
							categories: entry.categories ?? [],
							sponsored: entry.sponsored ?? false,
							featured: entry.featured ?? false,
						},
					};
				}) as SavedEntry[],
				collections: collections.map((c) => ({
					_id: c._id.toString(),
					name: c.name as string,
				})) as CollectionItem[],
				authenticated: true,
				isPro,
			};
		} catch {
			return {
				saves: [] as SavedEntry[],
				collections: [] as CollectionItem[],
				authenticated: true,
				isPro: false,
			};
		}
	});

export const Route = createFileRoute("/library")({
	loader: () => fetchLibrary(),
	head: () => ({
		meta: [{ title: "Library — Update Night" }],
	}),
	component: LibraryPage,
});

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

function LibraryPage() {
	const { saves, collections: initialCollections, authenticated, isPro } = Route.useLoaderData();
	const [collections, setCollections] = useState<CollectionItem[]>(initialCollections);
	const [activeCollection, setActiveCollection] = useState<string | null>(null);
	const [newFolderMode, setNewFolderMode] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [creating, setCreating] = useState(false);

	const [viewMode, setViewMode] = useState<ViewMode>("grid");
	const [centered, setCentered] = useState(true);

	useEffect(() => {
		const storedMode = localStorage.getItem("libraryViewMode");
		if (isViewMode(storedMode)) setViewMode(storedMode);

		const storedCentered = localStorage.getItem("libraryCentered");
		if (storedCentered !== null) setCentered(storedCentered === "true");
	}, []);

	const handleViewMode = (m: ViewMode) => {
		setViewMode(m);
		localStorage.setItem("libraryViewMode", m);
	};

	const handleCenteredToggle = () => {
		const next = !centered;
		setCentered(next);
		localStorage.setItem("libraryCentered", String(next));
	};

	if (!authenticated) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<h1 className="mb-3 font-medium text-2xl text-foreground">
					Your library
				</h1>
				<p className="mb-6 text-sm text-foreground/60">
					Sign in to save tools, skills, and MCP servers to your personal
					library.
				</p>
				<Link
					className={buttonVariants({ variant: "default" })}
					to="/login"
				>
					Sign in
				</Link>
			</div>
		);
	}

	const filteredSaves = !isPro
		? saves
		: activeCollection === null
			? saves
			: activeCollection === "__unsorted__"
				? saves.filter((s) => s.collectionIds.length === 0)
				: saves.filter((s) => s.collectionIds.includes(activeCollection));

	const handleCreateFolder = async () => {
		const name = newFolderName.trim();
		if (!name) return;
		setCreating(true);
		const result = await createCollection({ data: { name } });
		if (result.collection) {
			setCollections((prev) => [result.collection as CollectionItem, ...prev]);
		}
		setNewFolderName("");
		setNewFolderMode(false);
		setCreating(false);
	};

	const handleDeleteCollection = async (colId: string) => {
		await deleteCollection({ data: { collectionId: colId } });
		setCollections((prev) => prev.filter((c) => c._id !== colId));
		if (activeCollection === colId) setActiveCollection(null);
	};

	const unsortedCount = saves.filter((s) => s.collectionIds.length === 0).length;
	const discoveryItems = filteredSaves.map(toDiscoveryEntry);

	return (
		<PreviewProvider>
			<div className={`px-4 pb-8 ${centered ? "mx-auto max-w-6xl" : "w-full"}`}>
				<PageHeader
					className="mb-6 pt-8"
					subtitle="Your saved tools, skills, and MCP servers."
					title="Library"
				/>

				{/* Collection filter tabs — pro only */}
				{isPro ? (
					<div className="mb-6 flex flex-wrap items-center gap-1.5">
						<Button
							variant="ghost"
							className={cn(
								"gap-1.5 rounded-full px-3 py-1 text-xs h-auto",
								activeCollection === null
									? "bg-foreground text-background hover:bg-foreground hover:text-background"
									: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground",
							)}
							onClick={() => setActiveCollection(null)}
						>
							All
							<span className="opacity-60">{saves.length}</span>
						</Button>

						{collections.map((col) => {
							const count = saves.filter((s) => s.collectionIds.includes(col._id)).length;
							return (
								<div className="group/col flex items-center gap-1" key={col._id}>
									<Button
										variant="ghost"
										className={cn(
											"gap-1.5 rounded-full px-3 py-1 text-xs h-auto",
											activeCollection === col._id
												? "bg-foreground text-background hover:bg-foreground hover:text-background"
												: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground",
										)}
										onClick={() =>
											setActiveCollection(activeCollection === col._id ? null : col._id)
										}
									>
										<IconFolder className="size-3 shrink-0" />
										{col.name}
										<span className="opacity-60">{count}</span>
									</Button>
									<Button
										aria-label={`Delete ${col.name}`}
										variant="ghost"
										size="icon-xs"
									className="pointer-events-none size-7 shrink-0 p-0 opacity-0 transition-opacity text-foreground/30 hover:text-red-400 group-hover/col:pointer-events-auto group-hover/col:opacity-100"
										onClick={() => handleDeleteCollection(col._id)}
									>
										<IconX className="size-3" />
									</Button>
								</div>
							);
						})}

						{unsortedCount > 0 && (
							<Button
								variant="ghost"
								className={cn(
									"gap-1.5 rounded-full px-3 py-1 text-xs h-auto",
									activeCollection === "__unsorted__"
										? "bg-foreground text-background hover:bg-foreground hover:text-background"
										: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground",
								)}
								onClick={() =>
									setActiveCollection(
										activeCollection === "__unsorted__" ? null : "__unsorted__",
									)
								}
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
									disabled={creating || !newFolderName.trim()}
									onClick={handleCreateFolder}
								>
									<IconFolderPlus className="size-3.5" />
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
									<IconX className="size-3.5" />
								</Button>
							</div>
						) : (
							<Button
								variant="ghost"
								className="gap-1 rounded-full px-3 py-1 text-foreground/40 text-xs h-auto hover:bg-foreground/8 hover:text-foreground/60"
								onClick={() => setNewFolderMode(true)}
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
							className={cn(buttonVariants({ variant: "default", size: "sm" }), "shrink-0")}
							to="/pricing"
						>
							Upgrade
						</Link>
					</div>
				)}

				<ViewModeToggle
					centered={centered}
					mode={viewMode}
					onChange={handleViewMode}
					onCenteredToggle={handleCenteredToggle}
				/>

				{discoveryItems.length === 0 ? (
					<div className="py-16 text-center">
						<p className="mb-4 text-sm text-foreground/40">
							{activeCollection !== null
								? "No saves in this folder."
								: "Nothing saved yet."}
						</p>
						{activeCollection === null && (
							<Link className="text-primary text-sm hover:underline" to="/tools">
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
		</PreviewProvider>
	);
}
