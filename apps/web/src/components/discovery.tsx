"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import {
	AlignCenter,
	Columns2,
	GalleryHorizontal,
	LayoutGrid,
	List,
	X,
} from "lucide-react";
import Link from "next/link";
import type React from "react";
import { useEffect, useState } from "react";
import { DiscoveryRow } from "@/src/components/discovery-row";
import { PageHeader } from "@/src/components/page-header";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import type { ViewMode } from "@/src/lib/discovery-settings";
import {
	loadDiscoveryPreferences,
	storeDiscoveryPreferences,
	VIEW_MODES,
} from "@/src/lib/discovery-settings";

export { DiscoveryRow } from "@/src/components/discovery-row";
export type { DiscoveryEntry } from "@/src/lib/catalog-entry";
export { entryHref } from "@/src/lib/catalog-entry";
export type { ViewMode } from "@/src/lib/discovery-settings";

export interface DiscoveryCategory {
	items: DiscoveryEntry[];
	name: string;
}

export interface DiscoveryData {
	categories: DiscoveryCategory[];
	featuredItems: DiscoveryEntry[];
	filteredCategory?: string;
	filteredItems?: DiscoveryEntry[];
	newItems: DiscoveryEntry[];
}

export function DiscoveryView({
	data,
	emptyMessage,
	viewMode = "carousel",
}: {
	data: DiscoveryData;
	emptyMessage: string;
	viewMode?: ViewMode;
}) {
	const { newItems, featuredItems, categories } = data;

	if (newItems.length === 0 && featuredItems.length === 0) {
		return <EmptyState title={emptyMessage} />;
	}

	return (
		<>
			{featuredItems.length > 0 && (
				<DiscoveryRow
					items={featuredItems}
					title="Editor's Picks"
					viewMode={viewMode}
				/>
			)}
			<DiscoveryRow
				items={newItems}
				title="Latest Additions"
				viewMode={viewMode}
			/>
			{categories.map((cat) => (
				<DiscoveryRow
					badgeVariant="category"
					items={cat.items}
					key={cat.name}
					title={cat.name}
					viewMode={viewMode}
				/>
			))}
		</>
	);
}

export const VIEW_MODE_ICONS: Record<ViewMode, React.ReactElement> = {
	carousel: <GalleryHorizontal className="h-4 w-4" />,
	grid: <LayoutGrid className="h-4 w-4" />,
	list: <List className="h-4 w-4" />,
	masonry: <Columns2 className="h-4 w-4" />,
};

export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
	carousel: "Carousel",
	grid: "Grid",
	list: "List",
	masonry: "Masonry",
};

export function ViewModeToggle({
	mode,
	onChange,
	centered,
	onCenteredToggle,
}: {
	mode: ViewMode;
	onChange: (m: ViewMode) => void;
	centered: boolean;
	onCenteredToggle: () => void;
}) {
	const modes = VIEW_MODES;
	return (
		<div className="flex w-fit items-center gap-0.5 rounded-full bg-frame p-1">
			{modes.map((m) => (
				<Button
					aria-label={VIEW_MODE_LABELS[m]}
					aria-pressed={mode === m}
					className={`rounded-full ${
						mode === m
							? "bg-foreground text-background shadow-sm hover:bg-foreground hover:text-background dark:hover:bg-foreground dark:hover:text-background"
							: "text-foreground/50"
					}`}
					key={m}
					onClick={() => onChange(m)}
					size="icon-sm"
					title={VIEW_MODE_LABELS[m]}
					variant="ghost"
				>
					{VIEW_MODE_ICONS[m]}
				</Button>
			))}
			<div className="mx-1 h-4 w-px bg-border/60" />
			<Button
				aria-label="Toggle centered layout"
				aria-pressed={centered}
				className={`rounded-full ${
					centered
						? "bg-foreground text-background shadow-sm hover:bg-foreground hover:text-background dark:hover:bg-foreground dark:hover:text-background"
						: "text-foreground/50"
				}`}
				onClick={onCenteredToggle}
				size="icon-sm"
				title="Centered layout"
				variant="ghost"
			>
				<AlignCenter className="h-4 w-4" />
			</Button>
		</div>
	);
}

// Owns the shared browse chrome: view-mode + centered-layout state (persisted to
// localStorage), the floating ViewModeToggle, and the centered container. Every
// browse surface (home, library, publishers, tools/skills/mcp) renders through
// this so the toolbar logic lives in exactly one place.
export function DiscoveryShell({
	storageKey,
	defaultMode = "carousel",
	defaultCentered = false,
	children,
}: {
	storageKey: string;
	defaultMode?: ViewMode;
	defaultCentered?: boolean;
	children: (state: {
		centered: boolean;
		viewMode: ViewMode;
	}) => React.ReactNode;
}) {
	// Start from the defaults so the first client render matches the server HTML,
	// then load persisted preferences after mount. Reading localStorage during
	// render causes a hydration mismatch that tears down this subtree (and the
	// toolbar) on the client.
	const [viewMode, setViewMode] = useState<ViewMode>(defaultMode);
	const [centered, setCentered] = useState(defaultCentered);

	useEffect(() => {
		const preferences = loadDiscoveryPreferences(storageKey, {
			centered: defaultCentered,
			viewMode: defaultMode,
		});
		setViewMode(preferences.viewMode);
		setCentered(preferences.centered);
	}, [storageKey, defaultMode, defaultCentered]);

	const handleViewMode = (m: ViewMode) => {
		setViewMode(m);
		storeDiscoveryPreferences(storageKey, { centered, viewMode: m });
	};

	const handleCenteredToggle = () => {
		const next = !centered;
		setCentered(next);
		storeDiscoveryPreferences(storageKey, { centered: next, viewMode });
	};

	return (
		<div
			className={`mx-auto w-full px-4 pb-16 sm:px-8 ${centered ? "max-w-6xl" : "max-w-[1440px]"}`}
		>
			<div className="hidden justify-end pt-5 sm:flex">
				<ViewModeToggle
					centered={centered}
					mode={viewMode}
					onCenteredToggle={handleCenteredToggle}
					onChange={handleViewMode}
				/>
			</div>
			{children({ centered, viewMode })}
		</div>
	);
}

// Single client component behind every catalog listing page (tools/skills/mcp).
// Handles the page header, the category-filtered view, and the default discovery
// view, all driven by the shared DiscoveryShell toolbar.
export function DiscoveryBrowser({
	data,
	basePath,
	itemLabel,
	emptyMessage,
	title,
	subtitle,
	storageKey = "discovery",
}: {
	data: DiscoveryData;
	basePath: string;
	itemLabel: string;
	emptyMessage: string;
	title: string;
	subtitle: string;
	storageKey?: string;
}) {
	return (
		<DiscoveryShell defaultMode="grid" storageKey={storageKey}>
			{({ viewMode }) => (
				<>
					<PageHeader
						className="mb-10 pt-4"
						subtitle={subtitle}
						title={title}
					/>
					{data.filteredCategory && data.filteredItems ? (
						<>
							<div className="mb-6 flex items-center gap-3">
								<h2 className="font-semibold text-foreground text-lg">
									{data.filteredCategory}
								</h2>
								<Link
									className="flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground"
									href={basePath}
								>
									<X className="size-3" />
									Clear
								</Link>
							</div>
							{data.filteredItems.length === 0 ? (
								<EmptyState title={`No ${itemLabel} found in this category.`} />
							) : (
								<DiscoveryRow items={data.filteredItems} viewMode={viewMode} />
							)}
						</>
					) : (
						<DiscoveryView
							data={data}
							emptyMessage={emptyMessage}
							viewMode={viewMode}
						/>
					)}
				</>
			)}
		</DiscoveryShell>
	);
}
