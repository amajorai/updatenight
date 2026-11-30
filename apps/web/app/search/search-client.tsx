"use client";

import { Button } from "@updatenight/ui/components/button";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import { Grid } from "@updatenight/ui/components/grid";
import { Input } from "@updatenight/ui/components/input";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CartActionButton } from "@/src/components/cart-action-button";
import type { ComponentCardData } from "@/src/components/component-gallery";
import { OfflineSearchResults } from "@/src/components/offline/offline-catalog";
import { useOnline } from "@/src/lib/offline/use-online";
import type { SearchEntry } from "./types";

const ComponentCard = dynamic(
	() =>
		import("@/src/components/component-gallery").then(
			(module) => module.ComponentCard
		),
	{ ssr: false }
);

function toComponentCardData(
	entry: SearchEntry
): ComponentCardData | undefined {
	if (
		entry.kind !== "component" ||
		!(entry.componentLibrarySlug && entry.componentSlug)
	) {
		return;
	}
	return {
		_id: entry._id,
		autoPlayPreview: false,
		categories: entry.categories,
		componentLibrarySlug: entry.componentLibrarySlug,
		componentPreview: entry.componentPreview,
		componentSlug: entry.componentSlug,
		name: entry.name,
		ogImage: entry.ogImage,
		screenshots: entry.screenshots,
		tagline: entry.tagline,
	};
}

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
			<Grid cols={3}>
				{items.map((entry) => {
					const component = toComponentCardData(entry);
					return component ? (
						<ComponentCard component={component} key={entry._id} />
					) : (
						<div className="relative" key={entry._id}>
							<EntryCard entry={entry} />
							<div className="absolute top-2 right-2 z-10">
								<CartActionButton
									iconOnly
									item={{
										href:
											entry.kind === "component-library"
												? `/libraries/${encodeURIComponent(entry.slug)}`
												: `/${entry.kind === "mcp" ? "mcp" : `${entry.kind}s`}/${encodeURIComponent(entry.slug)}`,
										id: `${entry.kind}:${entry._id}`,
										kind: entry.kind,
										name: entry.name,
										tagline: entry.tagline,
									}}
								/>
							</div>
						</div>
					);
				})}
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
			{online && initialQuery && !initialBlurred && (
				<p className="mb-8 text-foreground/40 text-xs">
					{initialItems.length} result{initialItems.length === 1 ? "" : "s"} for{" "}
					<span className="text-foreground/70">&quot;{initialQuery}&quot;</span>
				</p>
			)}

			{online ? (
				renderResults({
					blurred: initialBlurred,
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
