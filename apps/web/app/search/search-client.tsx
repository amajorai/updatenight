"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { ErrorState } from "@/src/components/error-state";
import { ListPlace } from "@/src/components/list-place";
import { OfflineSearchResults } from "@/src/components/offline/offline-catalog";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { useOnline } from "@/src/lib/offline/use-online";
import type { SearchEntry } from "./types";

interface SearchClientProps {
	initialBlurred: boolean;
	/** The search itself did not work. */
	initialFailed?: boolean;
	initialItems: SearchEntry[];
	initialQuery: string;
}

function renderResults({
	blurred,
	failed,
	items,
	query,
	onUpgrade,
}: {
	blurred: boolean;
	failed: boolean;
	items: SearchEntry[];
	query: string;
	onUpgrade: () => void;
}) {
	if (blurred) {
		return <UpgradeCard onUpgrade={onUpgrade} resetTime="00:00" />;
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
				{items.map((entry) => (
					<CatalogEntryCard entry={entry} key={entry._id} />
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
	return <EmptyState title="Enter a search term above." />;
}

export function SearchClient({
	initialItems,
	initialBlurred,
	initialFailed = false,
	initialQuery,
}: SearchClientProps) {
	const router = useRouter();
	const online = useOnline();
	const [input, setInput] = useState(initialQuery);
	/** What the copy on this device is searched for while there is no connection. */
	const [offlineQuery, setOfflineQuery] = useState(initialQuery);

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
			<form className="mb-2 flex gap-2" onSubmit={handleSubmit}>
				<Input
					className="flex-1 border-0 bg-frame shadow-none focus-visible:border-transparent focus-visible:ring-0"
					inputSize="lg"
					maxLength={500}
					onChange={(e) => setInput(e.target.value)}
					placeholder="Search tools, skills, MCP servers, components..."
					type="search"
					value={input}
				/>
				<Button disabled={!input.trim()} size="lg" type="submit">
					Search
				</Button>
			</form>
			{online && initialQuery && !(initialBlurred || initialFailed) && (
				<p className="mb-8 text-muted-foreground text-xs">
					{initialItems.length} result{initialItems.length === 1 ? "" : "s"} for{" "}
					<span className="text-foreground">&quot;{initialQuery}&quot;</span>
				</p>
			)}

			{online ? (
				renderResults({
					blurred: initialBlurred,
					failed: initialFailed,
					items: initialItems,
					query: initialQuery,
					onUpgrade: () => router.push("/pricing"),
				})
			) : (
				<OfflineSearchResults className="mt-6" query={offlineQuery} />
			)}
		</div>
	);
}
