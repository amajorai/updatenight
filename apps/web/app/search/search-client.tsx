"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Input } from "@updatenight/ui/components/input";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import type { SearchEntry } from "./types";

interface SearchClientProps {
	initialBlurred: boolean;
	initialItems: SearchEntry[];
	initialQuery: string;
}

function renderResults({
	blurred,
	items,
	query,
	onUpgrade,
}: {
	blurred: boolean;
	items: SearchEntry[];
	query: string;
	onUpgrade: () => void;
}) {
	if (blurred) {
		return <UpgradeCard onUpgrade={onUpgrade} resetTime="00:00" />;
	}
	if (items.length > 0) {
		return (
			<div className="grid grid-cols-1 gap-4 lg:grid-cols-3 min-[480px]:grid-cols-2">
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
	initialQuery,
}: SearchClientProps) {
	const router = useRouter();
	const [input, setInput] = useState(initialQuery);

	useEffect(() => {
		setInput(initialQuery);
	}, [initialQuery]);

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!input.trim()) {
			return;
		}
		const params = new URLSearchParams({ q: input.trim() });
		router.push(`/search?${params.toString()}`);
	}

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<form className="mb-2 flex gap-2" onSubmit={handleSubmit}>
				<Input
					className="flex-1"
					inputSize="lg"
					onChange={(e) => setInput(e.target.value)}
					placeholder="Search tools, skills, MCP servers, components..."
					type="search"
					value={input}
				/>
				<Button disabled={!input.trim()} size="lg" type="submit">
					Search
				</Button>
			</form>
			{initialQuery && !initialBlurred && (
				<p className="mb-8 text-muted-foreground text-xs">
					{initialItems.length} result{initialItems.length === 1 ? "" : "s"} for{" "}
					<span className="text-foreground">&quot;{initialQuery}&quot;</span>
				</p>
			)}

			{renderResults({
				blurred: initialBlurred,
				items: initialItems,
				query: initialQuery,
				onUpgrade: () => router.push("/pricing"),
			})}
		</div>
	);
}
