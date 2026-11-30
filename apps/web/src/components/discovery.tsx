"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import {
	AlignCenter,
	ChevronLeft,
	ChevronRight,
	Columns2,
	GalleryHorizontal,
	LayoutGrid,
	List,
	X,
} from "lucide-react";
import Link from "next/link";
import type React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { PageHeader } from "@/src/components/page-header";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import type { ViewMode } from "@/src/lib/discovery-settings";
import {
	loadDiscoveryPreferences,
	storeDiscoveryPreferences,
	VIEW_MODES,
} from "@/src/lib/discovery-settings";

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

// Carousel slot: narrower than a 375px phone, fixed from `sm` up.
const CAROUSEL_ITEM = "w-[80vw] max-w-80 shrink-0 sm:w-80";

interface CarouselTrackProps {
	cloneCount: number;
	clonesAfter: DiscoveryEntry[];
	clonesBefore: DiscoveryEntry[];
	items: DiscoveryEntry[];
	onClickCapture: (e: React.MouseEvent) => void;
	onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
	onScroll: () => void;
	scrollRef: React.RefObject<HTMLDivElement | null>;
}

function CarouselTrack({
	clonesAfter,
	clonesBefore,
	items,
	onClickCapture,
	onMouseDown,
	onScroll,
	scrollRef,
}: CarouselTrackProps) {
	return (
		<>
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions: drag-scroll carousel, keyboard nav via child links */}
			<div
				className="flex gap-4 overflow-x-auto pb-3"
				onClickCapture={onClickCapture}
				onMouseDown={onMouseDown}
				onScroll={onScroll}
				ref={scrollRef}
				style={{ scrollbarWidth: "none", cursor: "grab" }}
			>
				{clonesBefore.map((e) => (
					// Clones only fill the loop: hidden from assistive tech and tab order.
					<div
						aria-hidden="true"
						className={CAROUSEL_ITEM}
						inert
						key={`clone-b-${e._id}`}
					>
						<CatalogEntryCard className="h-full" entry={e} />
					</div>
				))}
				{items.map((e) => (
					<div className={CAROUSEL_ITEM} key={e._id}>
						<CatalogEntryCard className="h-full" entry={e} />
					</div>
				))}
				{clonesAfter.map((e) => (
					<div
						aria-hidden="true"
						className={CAROUSEL_ITEM}
						inert
						key={`clone-a-${e._id}`}
					>
						<CatalogEntryCard className="h-full" entry={e} />
					</div>
				))}
			</div>
		</>
	);
}

export function DiscoveryRow({
	title,
	items,
	href,
	badge,
	badgeVariant = "brand",
	viewMode = "carousel",
}: {
	title?: string;
	items: DiscoveryEntry[];
	href?: string;
	badge?: string;
	badgeVariant?: "brand" | "new" | "category";
	viewMode?: ViewMode;
}) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const dragging = useRef(false);
	const dragStartX = useRef(0);
	const dragScrollLeft = useRef(0);
	const itemWidth = useRef(0);
	const adjusting = useRef(false);
	const rafId = useRef(0);
	// The loop clones mount on the first press, focus, sideways wheel or
	// sideways scroll on the row, not on hover, so a page of many rows
	// hydrates and scrolls past them without the clones and without a forced
	// layout per row.
	const [looping, setLooping] = useState(false);
	const startLoop = () => {
		if (!looping) {
			setLooping(true);
		}
	};
	const onRowWheel = (e: React.WheelEvent) => {
		if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			startLoop();
		}
	};

	const CLONES = 5;
	const GAP = 16;
	const cloneCount = looping ? Math.min(CLONES, items.length) : 0;

	// Shift by the clones just added in front, before paint, so the cards in
	// view stay where they are.
	useLayoutEffect(() => {
		if (viewMode !== "carousel" || !cloneCount) {
			return;
		}
		const el = scrollRef.current;
		const first = el?.firstElementChild as HTMLElement | null | undefined;
		if (!(el && first)) {
			return;
		}
		itemWidth.current = first.getBoundingClientRect().width + GAP;
		el.scrollLeft += cloneCount * itemWidth.current;
	}, [viewMode, cloneCount]);

	if (!items.length) {
		return null;
	}

	const clonesBefore = cloneCount ? items.slice(-cloneCount) : [];
	const clonesAfter = items.slice(0, cloneCount);

	const onInfiniteScroll = () => {
		startLoop();
		if (adjusting.current) {
			return;
		}
		const el = scrollRef.current;
		const iw = itemWidth.current;
		if (!(el && iw)) {
			return;
		}
		const cloneWidth = cloneCount * iw;
		const realWidth = items.length * iw;
		if (el.scrollLeft < cloneWidth) {
			adjusting.current = true;
			el.scrollLeft += realWidth;
			requestAnimationFrame(() => {
				adjusting.current = false;
			});
		} else if (el.scrollLeft >= cloneWidth + realWidth) {
			adjusting.current = true;
			el.scrollLeft -= realWidth;
			requestAnimationFrame(() => {
				adjusting.current = false;
			});
		}
	};

	const animateTo = (el: HTMLDivElement, target: number) => {
		cancelAnimationFrame(rafId.current);
		const start = el.scrollLeft;
		const diff = target - start;
		const duration = 320;
		const startTime = performance.now();
		const step = (now: number) => {
			const t = Math.min((now - startTime) / duration, 1);
			const ease = 1 - (1 - t) ** 3;
			el.scrollLeft = start + diff * ease;
			if (t < 1) {
				rafId.current = requestAnimationFrame(step);
			}
		};
		rafId.current = requestAnimationFrame(step);
	};

	const scroll = (dir: "left" | "right") => {
		const el = scrollRef.current;
		const iw = itemWidth.current;
		if (!(el && iw)) {
			return;
		}
		const cloneWidth = cloneCount * iw;
		const realWidth = items.length * iw;
		let target = el.scrollLeft + (dir === "left" ? -700 : 700);
		if (target < cloneWidth) {
			target += realWidth;
		} else if (target >= cloneWidth + realWidth) {
			target -= realWidth;
		}
		animateTo(el, target);
	};

	const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
		const el = scrollRef.current;
		if (!el) {
			return;
		}
		cancelAnimationFrame(rafId.current);
		dragging.current = false;
		dragStartX.current = e.clientX;
		dragScrollLeft.current = el.scrollLeft;
		el.style.cursor = "grabbing";
		el.style.userSelect = "none";

		const onMouseMove = (ev: MouseEvent) => {
			const dx = ev.clientX - dragStartX.current;
			if (Math.abs(dx) > 4) {
				dragging.current = true;
				el.scrollLeft = dragScrollLeft.current - dx;
			}
		};

		const onMouseUp = () => {
			el.style.cursor = "grab";
			el.style.userSelect = "";
			document.removeEventListener("mousemove", onMouseMove);
			document.removeEventListener("mouseup", onMouseUp);
		};

		document.addEventListener("mousemove", onMouseMove);
		document.addEventListener("mouseup", onMouseUp);
	};

	const onClickCapture = (e: React.MouseEvent) => {
		if (dragging.current) {
			e.preventDefault();
			e.stopPropagation();
		}
	};

	const badgeVariantMap = {
		brand: "brand",
		new: "secondary",
		category: "outline",
	} as const;

	const hasHeader = Boolean(title || badge || href);
	const header = hasHeader ? (
		<div className="mb-4 flex items-center gap-2.5">
			{badge && (
				<Badge
					className="rounded-full text-xs"
					variant={badgeVariantMap[badgeVariant]}
				>
					{badge}
				</Badge>
			)}
			{title && (
				<h2 className="font-medium text-[15px] text-foreground tracking-[-0.01em]">
					{title}
				</h2>
			)}
			{href && (
				<Link
					className="ml-auto flex items-center gap-0.5 text-muted-foreground text-xs hover:text-foreground hover:underline"
					href={href}
				>
					View all <ChevronRight className="h-3 w-3" />
				</Link>
			)}
		</div>
	) : null;

	if (viewMode === "grid") {
		return (
			<section className="mb-10">
				{header}
				<div className="grid grid-cols-1 gap-x-5 gap-y-9 md:grid-cols-3 xl:grid-cols-4 min-[480px]:grid-cols-2">
					{items.map((e) => (
						<CatalogEntryCard entry={e} key={e._id} />
					))}
				</div>
			</section>
		);
	}

	if (viewMode === "list") {
		return (
			<section className="mb-10">
				<div className="mx-auto max-w-2xl">
					{header}
					<div className="flex flex-col gap-2">
						{items.map((e) => (
							<CatalogEntryCard entry={e} key={e._id} layout="row" />
						))}
					</div>
				</div>
			</section>
		);
	}

	if (viewMode === "masonry") {
		return (
			<section className="mb-10">
				{header}
				<div className="columns-1 gap-4 md:columns-3 lg:columns-4 min-[480px]:columns-2">
					{items.map((e) => (
						<div className="mb-4 break-inside-avoid" key={e._id}>
							<CatalogEntryCard entry={e} />
						</div>
					))}
				</div>
			</section>
		);
	}

	// carousel (default)
	return (
		<section className="group/row relative mb-10">
			{header}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions: only mounts the loop clones, the buttons and links inside stay the interactive parts */}
			<div
				className="relative"
				onFocus={startLoop}
				onPointerDown={startLoop}
				onWheel={onRowWheel}
			>
				<Button
					aria-label="Scroll left"
					className="absolute top-1/2 -left-4 z-10 -translate-y-1/2 rounded-full opacity-0 shadow-sm transition-opacity active:-translate-y-1/2! group-hover/row:opacity-100"
					onClick={() => scroll("left")}
					size="icon-sm"
					variant="outline"
				>
					<ChevronLeft className="h-4 w-4 text-foreground" />
				</Button>
				<CarouselTrack
					cloneCount={cloneCount}
					clonesAfter={clonesAfter}
					clonesBefore={clonesBefore}
					items={items}
					onClickCapture={onClickCapture}
					onMouseDown={onMouseDown}
					onScroll={onInfiniteScroll}
					scrollRef={scrollRef}
				/>
				<Button
					aria-label="Scroll right"
					className="absolute top-1/2 -right-4 z-10 -translate-y-1/2 rounded-full opacity-0 shadow-sm transition-opacity active:-translate-y-1/2! group-hover/row:opacity-100"
					onClick={() => scroll("right")}
					size="icon-sm"
					variant="outline"
				>
					<ChevronRight className="h-4 w-4 text-foreground" />
				</Button>
			</div>
		</section>
	);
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
