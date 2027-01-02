"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";
import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { ErrorState } from "@/src/components/error-state";
import { ListPlace } from "@/src/components/list-place";
import { OfflineSearchResults } from "@/src/components/offline/offline-catalog";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { useOnline } from "@/src/lib/offline/use-online";
import { moreResultsHref, searchCount } from "@/src/lib/search-count";
import type { SearchEntry } from "./types";

interface SearchClientProps {
	initialBlurred: boolean;
	/** The search itself did not work. */
	initialFailed?: boolean;
	initialItems: SearchEntry[];
	/** The one kind that was searched, when the address names one. */
	initialKind?: string;
	/** What to tell the visitor when the search failed at a limit. */
	initialLimit?: string;
	initialQuery: string;
}

function renderResults({
	blurred,
	failed,
	items,
	limit,
	query,
	onUpgrade,
}: {
	blurred: boolean;
	failed: boolean;
	items: SearchEntry[];
	limit?: string;
	query: string;
	onUpgrade: () => void;
}) {
	if (blurred) {
		return <UpgradeCard onUpgrade={onUpgrade} resetTime="00:00" />;
	}
	if (failed && limit) {
		// No Retry here: it would only be refused again.
		return (
			<div role="alert">
				<EmptyState description={limit} title="Too many searches" />
			</div>
		);
	}
	if (failed) {
		return (
			<ErrorState
				description="We could not search right now. Try again in a moment."
				title="The search did not work"
			/>
		);
	}
	if (items.length > 0) {
		return (
			<div className="grid grid-cols-1 gap-4 lg:grid-cols-3 min-[480px]:grid-cols-2">
				<ListPlace key={query} />
				{items.map((entry, index) => (
					<CatalogEntryCard
						entry={entry}
						headingLevel="h2"
						key={entry._id}
						priority={index === 0}
					/>
				))}
			</div>
		);
	}
	if (query) {
		return (
			<EmptyState
				description="Try different keywords."
				title={`No results for "${query}"`}
			/>
		);
	}
	return (
		<EmptyState
			description="Tools, skills, MCP servers and components."
			icon={<Search aria-hidden="true" className="size-5" />}
			title="Search the directory"
		/>
	);
}

export function SearchClient({
	initialItems,
	initialBlurred,
	initialFailed = false,
	initialKind,
	initialLimit,
	initialQuery,
}: SearchClientProps) {
	const router = useRouter();
	const online = useOnline();
	const [input, setInput] = useState(initialQuery);
	/** What the copy on this device is searched for while there is no connection. */
	const [offlineQuery, setOfflineQuery] = useState(initialQuery);

	const moreHref = moreResultsHref(
		initialItems.length,
		initialQuery,
		initialKind
	);

	useEffect(() => {
		setInput(initialQuery);
		setOfflineQuery(initialQuery);
	}, [initialQuery]);

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		const query = input.trim();
		if (!query) {
			return;
		}
		const href = `/search?${new URLSearchParams({ q: query }).toString()}`;
		if (!online) {
			// No request can be made: answer from the copy on this device.
			setOfflineQuery(query);
			window.history.replaceState(null, "", href);
			return;
		}
		router.push(href);
	}

	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-8`}>
			<h1 className="sr-only">Search</h1>
			<form className="mb-4 flex gap-2" onSubmit={handleSubmit}>
				<Input
					aria-label="Search Update Night"
					className="flex-1 border-0 bg-frame px-4 shadow-none focus-visible:border-transparent focus-visible:ring-0"
					inputSize="lg"
					maxLength={500}
					onChange={(e) => setInput(e.target.value)}
					placeholder="Search tools, skills, MCP servers, components..."
					type="search"
					value={input}
				/>
				<Button
					className="h-11 px-5"
					disabled={!input.trim()}
					size="lg"
					type="submit"
				>
					Search
				</Button>
			</form>
			{online && initialQuery && !(initialBlurred || initialFailed) && (
				<p className="mb-8 text-muted-foreground text-xs">
					{searchCount(initialItems.length)} for{" "}
					<span className="text-foreground">&quot;{initialQuery}&quot;</span>
					{moreHref && (
						<>
							{". "}
							<Link
								className="text-foreground underline underline-offset-2"
								href={moreHref}
							>
								Search the whole directory
							</Link>
						</>
					)}
				</p>
			)}

			{online ? (
				renderResults({
					blurred: initialBlurred,
					failed: initialFailed,
					items: initialItems,
					limit: initialLimit,
					query: initialQuery,
					onUpgrade: () => router.push("/pricing"),
				})
			) : (
				<OfflineSearchResults className="mt-6" query={offlineQuery} />
			)}
		</div>
	);
}
