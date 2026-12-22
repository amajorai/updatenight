"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { PricingBadge } from "@updatenight/ui/components/pricing-badge";
import { Tag } from "@updatenight/ui/components/tag";
import { useTimeZone } from "@updatenight/ui/components/time-zone";
import { formatTime, isPlainDay } from "@updatenight/ui/lib/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { WifiOff } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import {
	type CatalogCopy,
	type CatalogEntry,
	type CatalogNews,
	type CatalogView,
	catalogEntryPath,
	FULL_PAGE_NEEDS_CONNECTION,
	findEntryByPath,
	kindLabel,
	listByKinds,
	OFFLINE_RESULTS_NOTE,
	searchCatalog,
	searchNews,
} from "@/src/lib/offline/catalog";
import {
	readCatalogCopy,
	subscribeCatalogCopy,
} from "@/src/lib/offline/catalog-store";

const LISTING_LIMIT = 60;
const NEWS_LIMIT = 100;
const rowListClass =
	"divide-y divide-foreground/[0.06] overflow-hidden rounded-xl border border-foreground/[0.06]";
const rowLinkClass =
	"flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.04] focus-visible:outline-none";
const mutedClass = "text-foreground/55 text-sm";

/**
 * The catalog copy of this device. `undefined` while it is read, `null` when
 * there is none. It is read only while `active` is true.
 */
export function useCatalogCopy(
	active: boolean
): CatalogCopy | null | undefined {
	const [copy, setCopy] = useState<CatalogCopy | null | undefined>(undefined);

	useEffect(() => {
		if (!active) {
			return;
		}
		let cancelled = false;
		const load = () => {
			readCatalogCopy()
				.then((value) => {
					if (!cancelled) {
						setCopy(value);
					}
				})
				.catch(() => undefined);
		};
		load();
		const stop = subscribeCatalogCopy(load);
		return () => {
			cancelled = true;
			stop();
		};
	}, [active]);

	return copy;
}

function savedAgo(savedAt: number): string {
	return savedAt > 0
		? `Saved ${formatDistanceToNow(savedAt, { addSuffix: true })}`
		: "";
}

function newsDate(date: string, zone: string): string {
	return formatTime(date, "date", isPlainDay(date) ? "UTC" : zone);
}

/** Says where the results come from and how old the copy is. */
function CopyNote({ copy }: { copy: CatalogCopy }) {
	return (
		<p
			className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-foreground/55 text-xs"
			data-testid="offline-results-note"
		>
			<WifiOff aria-hidden="true" className="size-3.5 shrink-0" />
			<span>{OFFLINE_RESULTS_NOTE}</span>
			<span className="text-foreground/40">{savedAgo(copy.savedAt)}</span>
		</p>
	);
}

function NoCopy({ loading }: { loading: boolean }) {
	return (
		<p
			className={cn(
				"rounded-xl border border-foreground/[0.06] px-4 py-6",
				mutedClass
			)}
			data-testid="offline-no-copy"
		>
			{loading
				? "Looking for your saved copy…"
				: "The catalog is not saved on this device yet. It is saved the next time you open Update Night with a connection."}
		</p>
	);
}

function EntryRows({
	entries,
	onNavigate,
}: {
	entries: CatalogEntry[];
	onNavigate?: () => void;
}) {
	return (
		<ul className={rowListClass} data-testid="offline-entry-rows">
			{entries.map((entry) => (
				<li key={`${entry.kind}:${entry.id}`}>
					{/* A plain link on purpose: a full page load is what works offline. */}
					<a
						className={rowLinkClass}
						href={catalogEntryPath(entry)}
						onClick={onNavigate}
					>
						<span className="min-w-0">
							<span className="block truncate font-medium text-foreground text-sm">
								{entry.name}
							</span>
							<span className="block truncate text-foreground/50 text-xs">
								{entry.tagline || kindLabel(entry.kind)}
							</span>
						</span>
						<span className="hidden shrink-0 items-center gap-2 text-foreground/40 text-xs sm:flex">
							{kindLabel(entry.kind)}
							{entry.pricing !== "unknown" && (
								<PricingBadge pricing={entry.pricing} />
							)}
						</span>
					</a>
				</li>
			))}
		</ul>
	);
}

function NewsRows({ news }: { news: CatalogNews[] }) {
	const { zone } = useTimeZone();
	return (
		<ul className={rowListClass} data-testid="offline-news-rows">
			{news.map((item) => (
				<li key={item.id}>
					<a
						className={rowLinkClass}
						href={item.url}
						rel="noopener noreferrer"
						target="_blank"
					>
						<span className="min-w-0">
							<span className="block truncate font-medium text-foreground text-sm">
								{item.title}
							</span>
							<span className="block truncate text-foreground/50 text-xs">
								{[item.source, newsDate(item.date, zone)]
									.filter(Boolean)
									.join(" · ")}
							</span>
						</span>
						<span className="hidden shrink-0 text-foreground/40 text-xs sm:inline">
							Needs a connection
						</span>
					</a>
				</li>
			))}
		</ul>
	);
}

/**
 * Search results from the copy on this device. Used by the search page, the
 * search dialog and the offline page while there is no connection.
 */
export function OfflineSearchResults({
	className,
	limit = LISTING_LIMIT,
	onNavigate,
	query,
	withNews = true,
}: {
	className?: string;
	limit?: number;
	/** Called when the visitor follows a result (the dialog closes itself). */
	onNavigate?: () => void;
	query: string;
	withNews?: boolean;
}) {
	const copy = useCatalogCopy(true);
	const entries = useMemo(
		() => (copy ? searchCatalog(copy.index, query, { limit }) : []),
		[copy, limit, query]
	);
	const news = useMemo(
		() => (copy && withNews ? searchNews(copy.index, query) : []),
		[copy, query, withNews]
	);

	if (!copy) {
		return <NoCopy loading={copy === undefined} />;
	}
	const trimmed = query.trim();
	return (
		<div className={className} data-testid="offline-search-results">
			<CopyNote copy={copy} />
			{trimmed === "" && (
				<p className={cn("py-6", mutedClass)}>
					Type a search term to search the {copy.index.entries.length} entries
					saved on this device.
				</p>
			)}
			{trimmed !== "" && entries.length === 0 && news.length === 0 && (
				<p className={cn("py-6", mutedClass)}>
					No offline results for &quot;{trimmed}&quot;. Try different keywords.
				</p>
			)}
			{entries.length > 0 && (
				<EntryRows entries={entries} onNavigate={onNavigate} />
			)}
			{news.length > 0 && (
				<>
					<h2 className="mt-6 mb-3 font-medium text-foreground text-sm">
						News
					</h2>
					<NewsRows news={news} />
				</>
			)}
		</div>
	);
}

/** The compact card of an entry whose own page is not saved on the device. */
function OfflineEntryCard({ entry }: { entry: CatalogEntry }) {
	const labels = [...new Set([...entry.categories, ...entry.tags])].slice(
		0,
		12
	);
	return (
		<article
			className="rounded-xl border border-foreground/[0.06] p-5"
			data-testid="offline-entry-card"
		>
			<p className="mb-1 text-foreground/45 text-xs">{kindLabel(entry.kind)}</p>
			<h2 className="font-medium text-foreground text-lg">{entry.name}</h2>
			{entry.tagline && (
				<p className="mt-1 text-foreground/60 text-sm">{entry.tagline}</p>
			)}
			<div className="mt-4 flex flex-wrap items-center gap-1.5">
				{entry.pricing !== "unknown" && (
					<PricingBadge pricing={entry.pricing} />
				)}
				{labels.map((label) => (
					<Tag key={label} label={label} />
				))}
			</div>
			<p className="mt-4 text-foreground/50 text-xs">
				{FULL_PAGE_NEEDS_CONNECTION}
			</p>
		</article>
	);
}

function OfflineSearchView({ initialQuery }: { initialQuery: string }) {
	const [input, setInput] = useState(initialQuery);
	const [query, setQuery] = useState(initialQuery);

	function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next = input.trim();
		setQuery(next);
		const params = new URLSearchParams(next ? { q: next } : {});
		const search = params.toString();
		// Keeps the address in step, so Retry asks for this search.
		window.history.replaceState(
			null,
			"",
			search ? `/search?${search}` : "/search"
		);
	}

	return (
		<>
			<form className="mb-4 flex gap-2" onSubmit={handleSubmit}>
				<Input
					aria-label="Search the saved copy"
					className="flex-1"
					onChange={(event) => setInput(event.target.value)}
					placeholder="Search tools, skills, MCP servers, components..."
					type="search"
					value={input}
				/>
				<Button type="submit">Search</Button>
			</form>
			<OfflineSearchResults query={query} />
		</>
	);
}

function OfflineListingView({
	copy,
	view,
}: {
	copy: CatalogCopy;
	view: Extract<CatalogView, { kind: "listing" }>;
}) {
	const [filter, setFilter] = useState("");
	const total = useMemo(
		() =>
			copy.index.entries.filter((entry) => view.kinds.includes(entry.kind))
				.length,
		[copy, view]
	);
	const entries = useMemo(
		() =>
			filter.trim()
				? searchCatalog(copy.index, filter, {
						kinds: view.kinds,
						limit: LISTING_LIMIT,
					})
				: listByKinds(copy.index, view.kinds, LISTING_LIMIT),
		[copy, filter, view]
	);
	return (
		<>
			<h2 className="mb-3 font-medium text-foreground text-sm">
				{view.label} in your saved copy
			</h2>
			<CopyNote copy={copy} />
			<Input
				aria-label={`Filter ${view.label}`}
				className="mb-3"
				onChange={(event) => setFilter(event.target.value)}
				placeholder={`Filter ${total} entries`}
				type="search"
				value={filter}
			/>
			{entries.length > 0 ? (
				<EntryRows entries={entries} />
			) : (
				<p className={cn("py-6", mutedClass)}>Nothing fits this filter.</p>
			)}
			{entries.length < total && filter.trim() === "" && (
				<p className="mt-3 text-foreground/40 text-xs">
					Showing the newest {entries.length} of {total}. Use the filter to find
					the others.
				</p>
			)}
		</>
	);
}

/**
 * What the copy on this device can show in place of a catalog page that is
 * not saved: the search, a listing, the news list or the compact card of one
 * entry. Says so when the copy does not hold the entry.
 */
export function OfflineCatalogView({ view }: { view: CatalogView }) {
	const copy = useCatalogCopy(view.kind !== "search");

	if (view.kind === "search") {
		return <OfflineSearchView initialQuery={view.query} />;
	}
	if (!copy) {
		return <NoCopy loading={copy === undefined} />;
	}
	if (view.kind === "listing") {
		return <OfflineListingView copy={copy} view={view} />;
	}
	if (view.kind === "news") {
		return (
			<>
				<h2 className="mb-3 font-medium text-foreground text-sm">
					News in your saved copy
				</h2>
				<CopyNote copy={copy} />
				<NewsRows news={copy.index.news.slice(0, NEWS_LIMIT)} />
			</>
		);
	}
	const entry = findEntryByPath(copy.index, view.path);
	return entry ? (
		<OfflineEntryCard entry={entry} />
	) : (
		<p className={mutedClass} data-testid="offline-entry-unknown">
			The saved copy of the catalog does not hold this page.
		</p>
	);
}
