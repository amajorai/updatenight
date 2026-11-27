"use client";

import type {
	CatalogEntryKind,
	ComponentPreview as PreviewDefinition,
	PricingTier,
} from "@updatenight/types";
import {
	getComponentLibraryHref,
	getComponentPageHref,
} from "@updatenight/types";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	AlignCenter,
	BadgeCheck,
	ChevronLeft,
	ChevronRight,
	Columns2,
	GalleryHorizontal,
	LayoutGrid,
	List,
	X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { CartActionButton } from "@/src/components/cart-action-button";
import { PageHeader } from "@/src/components/page-header";
import { SavePopover } from "@/src/components/save-popover";
import type { NewCatalogCartItem } from "@/src/lib/catalog-cart";
import type { ViewMode } from "@/src/lib/discovery-settings";
import {
	loadDiscoveryPreferences,
	storeDiscoveryPreferences,
	VIEW_MODES,
} from "@/src/lib/discovery-settings";

const ComponentPreview = dynamic(
	() =>
		import("@/src/components/component-preview").then(
			(module) => module.ComponentPreview
		),
	{ ssr: false }
);

export type { ViewMode } from "@/src/lib/discovery-settings";

export interface DiscoveryEntry {
	_id: string;
	brand?: { name: string; slug: string; logo?: string } | null;
	categories: string[];
	componentLibrarySlug?: string;
	componentPreview?: PreviewDefinition;
	componentSlug?: string;
	featured: boolean;
	// Overrides the default `/${kind}s/${slug}` link target (e.g. publishers).
	href?: string;
	kind: CatalogEntryKind;
	name: string;
	ogImage?: string;
	pricing: PricingTier;
	slug: string;
	sponsored: boolean;
	tagline: string;
	// When set, the card renders as a publisher (logo centered, no save/badges).
	variant?: "publisher";
	verified?: boolean;
}

// Route segment per entry kind. MCP detail pages live at `/mcp/...` (singular),
// unlike tools/skills which are pluralized.
const KIND_PATH: Record<CatalogEntryKind, string> = {
	tool: "tools",
	skill: "skills",
	mcp: "mcp",
	"component-library": "libraries",
	component: "libraries",
};

// Resolves the link target for a card, allowing publisher cards to override it.
export function entryHref(entry: DiscoveryEntry): string {
	if (entry.kind === "component-library") {
		return getComponentLibraryHref(entry.slug);
	}
	if (
		entry.kind === "component" &&
		entry.componentLibrarySlug &&
		entry.componentSlug
	) {
		return getComponentPageHref(
			entry.componentLibrarySlug,
			entry.componentSlug
		);
	}
	return entry.href ?? `/${KIND_PATH[entry.kind]}/${entry.slug}`;
}

function cartItemForEntry(entry: DiscoveryEntry): NewCatalogCartItem {
	return {
		href: entryHref(entry),
		id: `${entry.kind}:${entry._id}`,
		kind: entry.kind,
		name: entry.name,
		tagline: entry.tagline,
	};
}

function isComponentPage(entry: DiscoveryEntry): entry is DiscoveryEntry & {
	kind: "component";
	componentLibrarySlug: string;
	componentSlug: string;
} {
	return (
		entry.kind === "component" &&
		Boolean(entry.componentLibrarySlug && entry.componentSlug)
	);
}

function ComponentCardPreview({
	entry,
	className,
}: {
	entry: DiscoveryEntry;
	className?: string;
}) {
	return (
		<ComponentPreview
			autoPlay={false}
			className={className}
			compact
			fallbackImage={entry.ogImage}
			name={entry.name}
			preview={entry.componentPreview}
		/>
	);
}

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

function EntryBadges({ entry }: { entry: DiscoveryEntry }) {
	if (entry.sponsored) {
		return (
			<div className="absolute top-2 left-2 rounded bg-foreground/10 px-1.5 py-0.5 font-semibold text-[10px] text-foreground/70 ring-1 ring-foreground/20">
				Sponsored
			</div>
		);
	}
	if (entry.featured) {
		return (
			<div className="absolute top-2 left-2 rounded bg-foreground px-1.5 py-0.5 font-bold text-[10px] text-background uppercase tracking-wide">
				Pick
			</div>
		);
	}
	return null;
}

// Centered logo tile + name/description, shared by publisher grid/carousel cards.
function PublisherCardBody({ entry }: { entry: DiscoveryEntry }) {
	const href = entryHref(entry);

	return (
		<>
			<Link
				className="relative mb-3 flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-foreground/5 p-6 transition-colors group-hover/card:bg-foreground/10"
				href={href}
			>
				{entry.ogImage ? (
					<Image
						alt={entry.name}
						className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover/card:scale-105"
						height={120}
						src={entry.ogImage}
						width={200}
					/>
				) : (
					<span className="flex size-16 items-center justify-center rounded-2xl bg-foreground/10 font-bold text-3xl text-foreground/30">
						{entry.name[0]}
					</span>
				)}
			</Link>
			<Link className="block" href={href}>
				<div className="flex items-center gap-1">
					<span className="truncate font-semibold text-base text-foreground transition-colors group-hover/card:text-foreground/70">
						{entry.name}
					</span>
					{entry.verified && (
						<BadgeCheck className="size-3.5 shrink-0 text-primary" />
					)}
				</div>
				{entry.tagline && (
					<div className="mt-1 line-clamp-2 text-foreground/50 text-sm leading-relaxed">
						{entry.tagline}
					</div>
				)}
			</Link>
		</>
	);
}

/**
 * Blurred glow behind a card on hover. Mounted only after the first hover and
 * sized like the card image, so it reuses the optimized image already loaded.
 */
function HoverBlur({
	src,
	width,
	height,
}: {
	src: string;
	width: number;
	height: number;
}) {
	return (
		<Image
			alt=""
			aria-hidden="true"
			className="pointer-events-none absolute inset-0 h-full w-full scale-105 rounded-xl object-cover opacity-0 blur-md saturate-200 transition-opacity duration-500 group-hover/card:opacity-100"
			height={height}
			src={src}
			width={width}
		/>
	);
}

// Carousel card — fixed width, used in horizontal scroll rows
export function DiscoveryCard({
	entry,
	rank,
}: {
	entry: DiscoveryEntry;
	rank?: number;
}) {
	const [imgError, setImgError] = useState(false);
	const [hovered, setHovered] = useState(false);

	if (entry.variant === "publisher") {
		return (
			<div className="group/card relative w-96 flex-shrink-0">
				<PublisherCardBody entry={entry} />
			</div>
		);
	}

	return (
		<div
			className="group/card relative w-96 flex-shrink-0"
			onPointerEnter={() => setHovered(true)}
		>
			{rank !== undefined && (
				<div
					className="pointer-events-none absolute bottom-10 -left-1 z-10 select-none font-black text-8xl text-foreground leading-none"
					style={{ WebkitTextStroke: "2px currentColor", color: "transparent" }}
				>
					{rank}
				</div>
			)}
			<div className="relative mb-3 aspect-video overflow-hidden rounded-xl p-[3px] transition-colors group-hover/card:bg-foreground/10">
				{hovered && entry.ogImage && !imgError && (
					<HoverBlur height={216} src={entry.ogImage} width={384} />
				)}
				<div className="relative h-full w-full overflow-hidden rounded-lg bg-foreground/5">
					{isComponentPage(entry) ? (
						<div className="relative h-full w-full">
							<ComponentCardPreview className="h-full w-full" entry={entry} />
							<EntryBadges entry={entry} />
						</div>
					) : (
						<Link className="block h-full w-full" href={entryHref(entry)}>
							{entry.ogImage && !imgError ? (
								<Image
									alt={entry.name}
									className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
									height={216}
									onError={() => setImgError(true)}
									src={entry.ogImage}
									width={384}
								/>
							) : (
								<div className="flex h-full w-full items-center justify-center px-4 text-center font-bold text-2xl text-foreground/20 leading-tight">
									{entry.name}
								</div>
							)}
							<EntryBadges entry={entry} />
						</Link>
					)}
					<div className="absolute right-2 bottom-2 flex items-center gap-1">
						<CartActionButton iconOnly item={cartItemForEntry(entry)} />
						<SavePopover entryId={entry._id} ogImage={entry.ogImage} />
					</div>
				</div>
			</div>
			<Link className="block" href={entryHref(entry)}>
				<div className="truncate font-semibold text-base text-foreground transition-colors group-hover/card:text-foreground/70">
					{entry.name}
				</div>
				{entry.brand && (
					<div className="mt-0.5 flex items-center gap-1 text-foreground/40 text-xs">
						{entry.brand.logo && (
							<Image
								alt=""
								aria-hidden="true"
								className="size-3 rounded-full object-cover"
								height={12}
								src={entry.brand.logo}
								width={12}
							/>
						)}
						<span>{entry.brand.name}</span>
					</div>
				)}
				<div className="mt-1 line-clamp-2 text-foreground/50 text-sm leading-relaxed">
					{entry.tagline}
				</div>
			</Link>
		</div>
	);
}

function GridCard({ entry, tall }: { entry: DiscoveryEntry; tall?: boolean }) {
	const [imgError, setImgError] = useState(false);
	const [hovered, setHovered] = useState(false);

	if (entry.variant === "publisher") {
		return (
			<div className="group/card">
				<PublisherCardBody entry={entry} />
			</div>
		);
	}

	return (
		<div className="group/card" onPointerEnter={() => setHovered(true)}>
			<div className="relative mb-3 aspect-video overflow-hidden rounded-xl p-[3px] transition-colors group-hover/card:bg-foreground/10">
				{hovered && entry.ogImage && !imgError && (
					<HoverBlur height={180} src={entry.ogImage} width={320} />
				)}
				<div className="relative h-full w-full overflow-hidden rounded-lg bg-foreground/5">
					{isComponentPage(entry) ? (
						<div className="relative h-full w-full">
							<ComponentCardPreview className="h-full w-full" entry={entry} />
							<EntryBadges entry={entry} />
						</div>
					) : (
						<Link className="block h-full w-full" href={entryHref(entry)}>
							{entry.ogImage && !imgError ? (
								<Image
									alt={entry.name}
									className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
									height={180}
									onError={() => setImgError(true)}
									src={entry.ogImage}
									width={320}
								/>
							) : (
								<div className="flex h-full w-full items-center justify-center px-4 text-center font-bold text-2xl text-foreground/20 leading-tight">
									{entry.name}
								</div>
							)}
							<EntryBadges entry={entry} />
						</Link>
					)}
					<div className="absolute right-2 bottom-2 flex items-center gap-1">
						<CartActionButton iconOnly item={cartItemForEntry(entry)} />
						<SavePopover entryId={entry._id} ogImage={entry.ogImage} />
					</div>
				</div>
			</div>
			<Link className="block" href={entryHref(entry)}>
				<div className="truncate font-semibold text-base text-foreground transition-colors group-hover/card:text-foreground/70">
					{entry.name}
				</div>
				{entry.brand && (
					<div className="mt-0.5 flex items-center gap-1 text-foreground/40 text-xs">
						{entry.brand.logo && (
							<Image
								alt=""
								aria-hidden="true"
								className="size-3 rounded-full object-cover"
								height={12}
								src={entry.brand.logo}
								width={12}
							/>
						)}
						<span>{entry.brand.name}</span>
					</div>
				)}
				<div
					className={`mt-1 text-foreground/50 text-sm leading-relaxed ${tall ? "line-clamp-4" : "line-clamp-2"}`}
				>
					{entry.tagline}
				</div>
			</Link>
		</div>
	);
}

function ListItem({ entry }: { entry: DiscoveryEntry }) {
	const [imgError, setImgError] = useState(false);

	if (entry.variant === "publisher") {
		const href = entryHref(entry);
		return (
			<div className="group/card flex items-center gap-4 py-3">
				<Link
					className="flex h-14 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded bg-foreground/5 p-2"
					href={href}
				>
					{entry.ogImage ? (
						<Image
							alt={entry.name}
							className="max-h-full max-w-full object-contain"
							height={40}
							src={entry.ogImage}
							width={80}
						/>
					) : (
						<span className="flex size-8 items-center justify-center rounded-lg bg-foreground/10 font-bold text-foreground/30 text-sm">
							{entry.name[0]}
						</span>
					)}
				</Link>
				<Link className="min-w-0 flex-1" href={href}>
					<div className="flex items-center gap-1">
						<span className="truncate font-semibold text-foreground text-sm transition-colors group-hover/card:text-foreground/70">
							{entry.name}
						</span>
						{entry.verified && (
							<BadgeCheck className="size-3.5 shrink-0 text-primary" />
						)}
					</div>
					{entry.tagline && (
						<div className="mt-0.5 line-clamp-2 text-foreground/50 text-xs leading-relaxed">
							{entry.tagline}
						</div>
					)}
				</Link>
			</div>
		);
	}

	return (
		<div className="group/card flex items-center gap-4 py-3">
			{isComponentPage(entry) ? (
				<div className="relative h-14 w-24 flex-shrink-0 overflow-hidden rounded bg-foreground/5">
					<ComponentCardPreview className="h-full w-full" entry={entry} />
				</div>
			) : (
				<Link
					className="relative h-14 w-24 flex-shrink-0 overflow-hidden rounded bg-foreground/5"
					href={entryHref(entry)}
				>
					{entry.ogImage && !imgError ? (
						<Image
							alt={entry.name}
							className="h-full w-full object-cover"
							height={56}
							onError={() => setImgError(true)}
							src={entry.ogImage}
							width={96}
						/>
					) : (
						<div className="flex h-full w-full items-center justify-center px-1 text-center font-bold text-[10px] text-foreground/20 leading-tight">
							{entry.name}
						</div>
					)}
				</Link>
			)}
			<Link className="min-w-0 flex-1" href={entryHref(entry)}>
				<div className="truncate font-semibold text-foreground text-sm transition-colors group-hover/card:text-foreground/70">
					{entry.name}
				</div>
				<div className="mt-0.5 line-clamp-2 text-foreground/50 text-xs leading-relaxed">
					{entry.tagline}
				</div>
			</Link>
			<div className="flex flex-shrink-0 items-center gap-2">
				<Badge className="rounded text-[10px] capitalize" variant="outline">
					{entry.kind}
				</Badge>
				<CartActionButton iconOnly item={cartItemForEntry(entry)} />
				<SavePopover entryId={entry._id} />
			</div>
		</div>
	);
}

interface CarouselTrackProps {
	cloneCount: number;
	clonesAfter: DiscoveryEntry[];
	clonesBefore: DiscoveryEntry[];
	items: DiscoveryEntry[];
	onClickCapture: (e: React.MouseEvent) => void;
	onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
	onScroll: () => void;
	ranked: boolean;
	scrollRef: React.RefObject<HTMLDivElement | null>;
}

function CarouselTrack({
	clonesAfter,
	clonesBefore,
	cloneCount,
	items,
	onClickCapture,
	onMouseDown,
	onScroll,
	ranked,
	scrollRef,
}: CarouselTrackProps) {
	return (
		<>
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions: drag-scroll carousel — keyboard nav via child links */}
			<div
				className="flex gap-4 overflow-x-auto pb-3"
				onClickCapture={onClickCapture}
				onMouseDown={onMouseDown}
				onScroll={onScroll}
				ref={scrollRef}
				style={{ scrollbarWidth: "none", cursor: "grab" }}
			>
				{clonesBefore.map((e, i) => (
					<DiscoveryCard
						entry={e}
						key={`clone-b-${e._id}`}
						rank={ranked ? items.length - cloneCount + i + 1 : undefined}
					/>
				))}
				{items.map((e, i) => (
					<DiscoveryCard
						entry={e}
						key={e._id}
						rank={ranked ? i + 1 : undefined}
					/>
				))}
				{clonesAfter.map((e, i) => (
					<DiscoveryCard
						entry={e}
						key={`clone-a-${e._id}`}
						rank={ranked ? i + 1 : undefined}
					/>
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
	ranked = false,
}: {
	title?: string;
	items: DiscoveryEntry[];
	href?: string;
	badge?: string;
	badgeVariant?: "brand" | "new" | "category";
	viewMode?: ViewMode;
	ranked?: boolean;
}) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const dragging = useRef(false);
	const dragStartX = useRef(0);
	const dragScrollLeft = useRef(0);
	const itemWidth = useRef(0);
	const adjusting = useRef(false);
	const rafId = useRef(0);

	const CLONES = 5;
	const GAP = 16;
	const cloneCount = Math.min(CLONES, items.length);

	useEffect(() => {
		if (viewMode !== "carousel" || !items.length) {
			return;
		}
		const el = scrollRef.current;
		if (!el) {
			return;
		}
		requestAnimationFrame(() => {
			const first = el.firstElementChild as HTMLElement | null;
			if (!first) {
				return;
			}
			itemWidth.current = first.getBoundingClientRect().width + GAP;
			el.scrollLeft = cloneCount * itemWidth.current;
		});
	}, [viewMode, items.length, cloneCount]);

	if (!items.length) {
		return null;
	}

	const clonesBefore = items.slice(-cloneCount);
	const clonesAfter = items.slice(0, cloneCount);

	const onInfiniteScroll = () => {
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
					className="rounded border border-white/20 bg-white/10 text-[10px] uppercase tracking-wide backdrop-blur-md"
					variant={badgeVariantMap[badgeVariant]}
				>
					{badge}
				</Badge>
			)}
			{title && (
				<h2 className="font-semibold text-base text-foreground">{title}</h2>
			)}
			{href && (
				<Link
					className="ml-auto flex items-center gap-0.5 text-foreground/50 text-xs hover:text-foreground hover:underline"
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
				<div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
					{items.map((e) => (
						<GridCard entry={e} key={e._id} />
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
					<div className="divide-y divide-border/30">
						{items.map((e) => (
							<ListItem entry={e} key={e._id} />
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
				<div className="columns-2 gap-5 sm:columns-3 md:columns-4">
					{items.map((e) => (
						<div className="mb-5 break-inside-avoid" key={e._id}>
							<GridCard entry={e} tall />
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
			<div className="relative">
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
					ranked={ranked}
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
		return (
			<div className="py-16 text-center text-foreground/40 text-sm">
				{emptyMessage}
			</div>
		);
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
		<div className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border/60 bg-background/80 p-1.5 shadow-lg backdrop-blur-md sm:bottom-16">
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
		<div className={`px-4 pb-8 ${centered ? "mx-auto max-w-6xl" : "w-full"}`}>
			<ViewModeToggle
				centered={centered}
				mode={viewMode}
				onCenteredToggle={handleCenteredToggle}
				onChange={handleViewMode}
			/>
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
		<DiscoveryShell storageKey={storageKey}>
			{({ viewMode }) => (
				<>
					<PageHeader className="mb-6 pt-8" subtitle={subtitle} title={title} />
					{data.filteredCategory && data.filteredItems ? (
						<>
							<div className="mb-6 flex items-center gap-3">
								<h2 className="font-semibold text-foreground text-lg">
									{data.filteredCategory}
								</h2>
								<Link
									className="flex items-center gap-1 text-foreground/40 text-xs transition-colors hover:text-foreground"
									href={basePath}
								>
									<X className="size-3" />
									Clear
								</Link>
							</div>
							{data.filteredItems.length === 0 ? (
								<p className="text-foreground/40 text-sm">
									No {itemLabel} found in this category.
								</p>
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
