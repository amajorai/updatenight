"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { Folder, Lock, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	PILL,
	pillClass,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { timeAgo } from "@/src/lib/time-ago";
import { inFolder } from "./folder-counts";
import {
	deletePageAction,
	listPagesAction,
	type PagesQuery,
} from "./pages-actions";
import { type LibraryPage, type LibraryPages, PAGE_TYPE_LABELS } from "./types";

const SEARCH_DELAY_MS = 300;
const NOT_DELETED = "Could not delete this page. Try again.";
const WWW_PREFIX = /^www\./;

/** One page of the list. A request that gets no answer is an error too. */
function readPages(query: PagesQuery): ReturnType<typeof listPagesAction> {
	return listPagesAction(query).catch(() => ({
		error: "Could not load your saved pages. Try again.",
		ok: false as const,
	}));
}

function hostOf(url: string): string {
	try {
		return new URL(url).hostname.replace(WWW_PREFIX, "");
	} catch {
		return url;
	}
}

function PageIcon({ page }: { page: LibraryPage }) {
	const [broken, setBroken] = useState(false);
	const icon = page.favicon ?? page.entry?.logo ?? null;
	if (!icon || broken) {
		return (
			<span
				aria-hidden="true"
				className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background font-medium text-[13px] text-foreground/60 uppercase"
			>
				{hostOf(page.url).charAt(0)}
			</span>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: a site's own small icon from its host; onError swaps in the letter
		<img
			alt=""
			className="size-8 shrink-0 rounded-lg bg-background object-contain p-1"
			height={32}
			loading="lazy"
			onError={() => setBroken(true)}
			referrerPolicy="no-referrer"
			src={icon}
			width={32}
		/>
	);
}

function PageCover({ src }: { src: string }) {
	const [broken, setBroken] = useState(false);
	if (broken) {
		return null;
	}
	return (
		// biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: a page's own preview image from its host; onError hides it
		<img
			alt=""
			className="hidden aspect-[1.91/1] w-28 shrink-0 rounded-lg bg-background object-cover sm:block"
			height={59}
			loading="lazy"
			onError={() => setBroken(true)}
			referrerPolicy="no-referrer"
			src={src}
			width={112}
		/>
	);
}

interface RowProps {
	deleting: boolean;
	now: number;
	onDelete: (page: LibraryPage) => void;
	page: LibraryPage;
}

function PageRow({ page, now, deleting, onDelete }: RowProps) {
	const site = page.siteName || hostOf(page.url);
	const when = timeAgo(page.createdAt, now);
	return (
		<li
			className="flex items-start gap-3 rounded-2xl bg-frame p-3 sm:p-4"
			data-key-row=""
		>
			<PageIcon page={page} />
			<div className="min-w-0 flex-1">
				<a
					className="line-clamp-2 font-medium text-[15px] text-foreground leading-snug underline-offset-2 hover:underline"
					data-key-open=""
					href={page.url}
					rel="noopener noreferrer"
					target="_blank"
				>
					{page.title}
				</a>
				<p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-foreground/60">
					<span className="truncate">{site}</span>
					<span aria-hidden="true">·</span>
					<span>{PAGE_TYPE_LABELS[page.type] ?? "Page"}</span>
					{when ? (
						<>
							<span aria-hidden="true">·</span>
							{/* A minute can pass between the server and the browser. */}
							<time dateTime={page.createdAt} suppressHydrationWarning>
								{when}
							</time>
						</>
					) : null}
					{page.folder ? (
						<>
							<span aria-hidden="true">·</span>
							<span className="inline-flex items-center gap-1">
								<Folder aria-hidden="true" className="size-3" />
								{page.folder.name}
							</span>
						</>
					) : null}
				</p>
				{page.note ? (
					<p className="mt-1.5 line-clamp-3 whitespace-pre-line text-[13.5px] text-foreground/75">
						{page.note}
					</p>
				) : null}
				{page.tags.length ? (
					<ul aria-label="Tags" className="mt-2 flex flex-wrap gap-1">
						{page.tags.map((tag) => (
							<Badge key={tag} render={<li />}>
								{tag}
							</Badge>
						))}
					</ul>
				) : null}
			</div>
			{page.cover ? <PageCover src={page.cover} /> : null}
			<button
				aria-label={`Delete ${page.title}`}
				className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:bg-background hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
				disabled={deleting}
				onClick={() => onDelete(page)}
				type="button"
			>
				<Trash2 aria-hidden="true" className="size-4" />
			</button>
		</li>
	);
}

interface SectionProps {
	/** Grows with each folder deleted here; its pages load again without it. */
	deletedFolders: number;
	/** The chosen folder, UNSORTED for the pages in none, null for all. */
	folder: string | null;
	/** The first pages of all folders. */
	initial: LibraryPages;
	onDeleted: (page: LibraryPage) => void;
}

/** What the list says when it has no row to show. */
function emptyText({
	filtering,
	folder,
	loading,
}: {
	filtering: boolean;
	folder: string | null;
	loading: boolean;
}): string {
	if (loading) {
		return "Loading";
	}
	if (filtering) {
		return "No saved pages match.";
	}
	return folder === null
		? "You have no saved pages left."
		: "No saved pages in this folder.";
}

/**
 * Pages saved from the browser extension: search, filter by kind, open and
 * delete, all of them or those of the chosen folder. Only the owner reads
 * them; the API checks that on every call.
 */
export function LibraryPagesSection({
	deletedFolders,
	folder,
	initial,
	onDeleted,
}: SectionProps) {
	// What the loaded pages have to belong to; `initial` is of all folders.
	const place = `${folder ?? ""}:${deletedFolders}`;
	const [loadedPlace, setLoadedPlace] = useState(
		folder === null ? place : null
	);
	const [pages, setPages] = useState(initial.items);
	const [nextBefore, setNextBefore] = useState(initial.nextBefore);
	const [query, setQuery] = useState("");
	const [type, setType] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const [seenTypes, setSeenTypes] = useState(
		() => new Set(initial.items.map((page) => page.type))
	);
	const [now] = useState(() => Date.now());
	const { confirm, dialog } = useConfirm();
	const request = useRef(0);
	const firstRun = useRef(folder === null);

	const addTypes = useCallback((items: LibraryPage[]) => {
		setSeenTypes(
			(current) => new Set([...current, ...items.map((page) => page.type)])
		);
	}, []);

	useEffect(() => {
		if (firstRun.current) {
			firstRun.current = false;
			return;
		}
		const ticket = ++request.current;
		const timer = setTimeout(
			async () => {
				setLoading(true);
				setError(null);
				const answer = await readPages({ folderId: folder, q: query, type });
				if (ticket !== request.current) {
					return;
				}
				setLoading(false);
				if (!answer.ok) {
					setError(answer.error);
					return;
				}
				setPages(answer.items);
				setNextBefore(answer.nextBefore);
				setLoadedPlace(place);
				addTypes(answer.items);
			},
			query ? SEARCH_DELAY_MS : 0
		);
		return () => clearTimeout(timer);
	}, [addTypes, folder, place, query, type]);

	const loadMore = async () => {
		if (!nextBefore || loading) {
			return;
		}
		const ticket = request.current;
		setLoading(true);
		const answer = await readPages({
			folderId: folder,
			q: query,
			type,
			before: nextBefore,
		});
		if (ticket !== request.current) {
			return;
		}
		setLoading(false);
		if (!answer.ok) {
			setError(answer.error);
			return;
		}
		setError(null);
		setPages((current) => [...current, ...answer.items]);
		setNextBefore(answer.nextBefore);
		addTypes(answer.items);
	};

	const remove = async (page: LibraryPage) => {
		const confirmed = await confirm({
			title: "Delete this page?",
			description: `"${page.title}" leaves Saved. This cannot be undone.`,
			actionLabel: "Delete",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setDeletingId(page._id);
		setError(null);
		const result = await deletePageAction(page._id).catch(() => null);
		setDeletingId(null);
		if (!result?.ok) {
			setError(NOT_DELETED);
			return;
		}
		setPages((current) => current.filter((item) => item._id !== page._id));
		onDeleted(page);
	};

	// Until the pages of the chosen folder are here, only its rows among the
	// loaded ones show, never those of another folder.
	const isLoaded = loadedPlace === place;
	const shown = pages.filter((page) => inFolder(page, folder));
	const filtering = query.trim() !== "" || type !== null;
	const types = Object.keys(PAGE_TYPE_LABELS).filter((key) =>
		seenTypes.has(key as LibraryPage["type"])
	);

	return (
		<section aria-labelledby="saved-pages-title" className="mb-10">
			<div className="mb-4 flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2
						className="font-medium text-[18px] text-foreground"
						id="saved-pages-title"
					>
						Saved pages
					</h2>
					<p className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-foreground/60">
						<Lock aria-hidden="true" className="size-3" />
						From the browser extension. Only you can see them.
					</p>
				</div>
				<div className="relative w-full sm:w-72">
					<Search
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-foreground/40"
					/>
					<Input
						aria-label="Search saved pages"
						className="h-9 rounded-full border-0 bg-frame pl-10 text-[13.5px] placeholder:text-foreground/60"
						maxLength={200}
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Search saved pages"
						type="search"
						value={query}
					/>
				</div>
			</div>

			{types.length > 1 ? (
				<fieldset className="mb-4 flex flex-wrap gap-1.5 border-0 p-0">
					<legend className="sr-only">Kind</legend>
					<button
						aria-pressed={type === null}
						className={pillClass(type === null, "h-8 px-3.5")}
						onClick={() => setType(null)}
						type="button"
					>
						All
					</button>
					{types.map((key) => (
						<button
							aria-pressed={type === key}
							className={pillClass(type === key, "h-8 px-3.5")}
							key={key}
							onClick={() => setType(type === key ? null : key)}
							type="button"
						>
							{PAGE_TYPE_LABELS[key as LibraryPage["type"]]}
						</button>
					))}
				</fieldset>
			) : null}

			{error ? (
				<p className="mb-3 text-destructive text-sm" role="alert">
					{error}
				</p>
			) : null}

			{shown.length ? (
				<ul aria-busy={loading} className="flex flex-col gap-2">
					{shown.map((page) => (
						<PageRow
							deleting={deletingId === page._id}
							key={page._id}
							now={now}
							onDelete={remove}
							page={page}
						/>
					))}
				</ul>
			) : null}
			{shown.length || (error && !isLoaded) ? null : (
				<p className={cn(PILL, "bg-frame text-foreground/60")} role="status">
					{emptyText({ filtering, folder, loading: !isLoaded })}
				</p>
			)}

			{nextBefore && isLoaded ? (
				<button
					className={cn(SECONDARY_ACTION, "mt-4")}
					disabled={loading}
					onClick={loadMore}
					type="button"
				>
					{loading ? "Loading" : "Show more"}
				</button>
			) : null}
			{dialog}
		</section>
	);
}
