"use client";

import { Button } from "@updatenight/ui/components/button";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import { Grid } from "@updatenight/ui/components/grid";
import { Input } from "@updatenight/ui/components/input";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
		return (
			<UpgradeCard
				matchCount={items.length}
				onUpgrade={onUpgrade}
				resetTime="00:00"
			/>
		);
	}
	if (items.length > 0) {
		return (
			<Grid cols={3}>
				{items.map((entry) => (
					<EntryCard entry={entry} key={entry._id} />
				))}
			</Grid>
		);
	}
	if (query) {
		return (
			<div className="py-16 text-center text-foreground/40 text-sm">
				No results for &quot;{query}&quot;. Try different keywords.
			</div>
		);
	}
	return (
		<div className="py-16 text-center text-foreground/40 text-sm">
			Enter a search term above.
		</div>
	);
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
					placeholder="Search tools, skills, MCP servers..."
					type="search"
					value={input}
				/>
				<Button disabled={!input.trim()} size="lg" type="submit">
					Search
				</Button>
			</form>
			{initialQuery && (
				<p className="mb-8 text-foreground/40 text-xs">
					{initialItems.length} result{initialItems.length === 1 ? "" : "s"} for{" "}
					<span className="text-foreground/70">&quot;{initialQuery}&quot;</span>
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
