import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { SavePopover } from "@/components/save-popover";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { authMiddleware } from "@/middleware/auth";
import { buttonVariants } from "@updatenight/ui/components/button";
import { deleteCollection, createCollection } from "@/lib/save-actions";
import { IconFolder, IconFolderPlus, IconX } from "@tabler/icons-react";
import { cn } from "@updatenight/ui/lib/utils";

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
	};
};

type CollectionItem = { _id: string; name: string };

const fetchLibrary = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		if (!context.session) {
			return {
				saves: [] as SavedEntry[],
				collections: [] as CollectionItem[],
				authenticated: false,
			};
		}
		try {
			const { connectMongo, Save, Collection } = await import("@updatenight/db");
			await connectMongo();
			const [rawSaves, rawCollections] = await Promise.all([
				Save.find({ userId: context.session.user.id })
					.populate("entryId")
					.sort({ createdAt: -1 })
					.lean(),
				Collection.find({ userId: context.session.user.id })
					.sort({ createdAt: -1 })
					.lean(),
			]);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const saves = rawSaves as any[];
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const collections = rawCollections as any[];
			return {
				saves: saves.map((s) => {
					const entry = s.entryId as {
						_id: { toString(): string };
						kind: string;
						slug: string;
						name: string;
						tagline: string;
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
						},
					};
				}) as SavedEntry[],
				collections: collections.map((c) => ({
					_id: c._id.toString(),
					name: c.name as string,
				})) as CollectionItem[],
				authenticated: true,
			};
		} catch {
			return {
				saves: [] as SavedEntry[],
				collections: [] as CollectionItem[],
				authenticated: true,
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

function LibraryPage() {
	const { saves, collections: initialCollections, authenticated } = Route.useLoaderData();
	const [collections, setCollections] = useState<CollectionItem[]>(initialCollections);
	const [activeCollection, setActiveCollection] = useState<string | null>(null);
	const [newFolderMode, setNewFolderMode] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");
	const [creating, setCreating] = useState(false);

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

	const filteredSaves =
		activeCollection === null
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

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<PageHeader
				className="mb-6"
				subtitle="Your saved tools, skills, and MCP servers."
				title="Library"
			/>

			{/* Collection filter tabs */}
			<div className="mb-6 flex flex-wrap items-center gap-1.5">
				<button
					className={cn(
						"flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors",
						activeCollection === null
							? "bg-foreground text-background"
							: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground",
					)}
					onClick={() => setActiveCollection(null)}
					type="button"
				>
					All
					<span className="opacity-60">{saves.length}</span>
				</button>

				{collections.map((col) => {
					const count = saves.filter((s) => s.collectionIds.includes(col._id)).length;
					return (
						<div className="group/col relative" key={col._id}>
							<button
								className={cn(
									"flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors pr-7",
									activeCollection === col._id
										? "bg-foreground text-background"
										: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground",
								)}
								onClick={() =>
									setActiveCollection(activeCollection === col._id ? null : col._id)
								}
								type="button"
							>
								<IconFolder className="size-3 shrink-0" />
								{col.name}
								<span className="opacity-60">{count}</span>
							</button>
							<button
								aria-label={`Delete ${col.name}`}
								className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-foreground/30 opacity-0 transition-opacity hover:text-red-400 group-hover/col:opacity-100"
								onClick={() => handleDeleteCollection(col._id)}
								type="button"
							>
								<IconX className="size-3" />
							</button>
						</div>
					);
				})}

				{unsortedCount > 0 && (
					<button
						className={cn(
							"flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors",
							activeCollection === "__unsorted__"
								? "bg-foreground text-background"
								: "bg-foreground/8 text-foreground/60 hover:bg-foreground/12 hover:text-foreground",
						)}
						onClick={() =>
							setActiveCollection(
								activeCollection === "__unsorted__" ? null : "__unsorted__",
							)
						}
						type="button"
					>
						Unsorted
						<span className="opacity-60">{unsortedCount}</span>
					</button>
				)}

				{newFolderMode ? (
					<div className="flex items-center gap-1">
						<input
							autoFocus
							className="rounded-full border border-foreground/20 bg-foreground/5 px-3 py-1 text-xs text-foreground outline-none placeholder:text-foreground/30 focus:border-foreground/40"
							disabled={creating}
							maxLength={100}
							onChange={(e) => setNewFolderName(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter") handleCreateFolder();
								if (e.key === "Escape") {
									setNewFolderMode(false);
									setNewFolderName("");
								}
							}}
							placeholder="Folder name"
							value={newFolderName}
						/>
						<button
							className="rounded p-1 text-foreground/50 hover:text-foreground/80 disabled:opacity-40"
							disabled={creating || !newFolderName.trim()}
							onClick={handleCreateFolder}
							type="button"
						>
							<IconFolderPlus className="size-3.5" />
						</button>
						<button
							className="rounded p-1 text-foreground/50 hover:text-foreground/80"
							onClick={() => {
								setNewFolderMode(false);
								setNewFolderName("");
							}}
							type="button"
						>
							<IconX className="size-3.5" />
						</button>
					</div>
				) : (
					<button
						className="flex items-center gap-1 rounded-full px-3 py-1 text-foreground/40 text-xs transition-colors hover:bg-foreground/8 hover:text-foreground/60"
						onClick={() => setNewFolderMode(true)}
						type="button"
					>
						<IconFolderPlus className="size-3" />
						New folder
					</button>
				)}
			</div>

			{filteredSaves.length === 0 ? (
				<div className="py-16 text-center">
					<p className="mb-4 text-sm text-foreground/40">
						{activeCollection !== null
							? "No saves in this folder."
							: "Nothing saved yet."}
					</p>
					{activeCollection === null && (
						<Link className="text-[#F5C518] text-sm hover:underline" to="/tools">
							Browse the catalog
						</Link>
					)}
				</div>
			) : (
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{filteredSaves.map((save) => (
						<div className="group/save relative rounded-md bg-foreground/5 p-4" key={save._id}>
							<div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover/save:opacity-100">
								<SavePopover
									entryId={save.entry._id}
									initialCollectionIds={save.collectionIds}
									initialSaveId={save._id}
									initialSaved
								/>
							</div>
							<Link
								className="mb-1 block font-medium text-sm text-foreground transition-colors hover:text-[#F5C518]"
								params={{ slug: save.entry.slug }}
								to={`/${save.entry.kind}s/$slug` as "/tools/$slug"}
							>
								{save.entry.name}
							</Link>
							<p className="mb-2 line-clamp-2 text-foreground/50 text-xs">
								{save.entry.tagline}
							</p>
							{save.collectionIds.length > 0 && (
								<div className="mb-2 flex flex-wrap gap-1">
									{save.collectionIds.map((colId) => {
										const col = collections.find((c) => c._id === colId);
										if (!col) return null;
										return (
											<span
												className="flex items-center gap-0.5 rounded bg-foreground/8 px-1.5 py-0.5 text-foreground/50 text-[10px]"
												key={colId}
											>
												<IconFolder className="size-2.5" />
												{col.name}
											</span>
										);
									})}
								</div>
							)}
							{save.tags.length > 0 && (
								<div className="flex flex-wrap gap-1">
									{save.tags.map((tag) => (
										<span
											className="rounded bg-foreground/10 px-1.5 py-0.5 text-foreground/60 text-xs"
											key={tag}
										>
											{tag}
										</span>
									))}
								</div>
							)}
							{save.note && (
								<p className="mt-2 line-clamp-2 text-foreground/40 text-xs italic">
									{save.note}
								</p>
							)}
						</div>
					))}
				</div>
			)}
		</div>
	);
}
