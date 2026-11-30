import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@updatenight/ui/components/badge";
import { DiscoveryCard, GridCard, ListItem } from "@/components/discovery-cards";
import type { DiscoveryEntry, ViewMode } from "@/components/discovery-types";

export function DiscoveryRow({
	title,
	items,
	href,
	badge,
	badgeVariant = "brand",
	viewMode = "carousel",
	ranked = false,
}: {
	title: string;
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
		if (viewMode !== "carousel" || !items.length) return;
		const el = scrollRef.current;
		if (!el) return;
		requestAnimationFrame(() => {
			const first = el.firstElementChild as HTMLElement | null;
			if (!first) return;
			itemWidth.current = first.getBoundingClientRect().width + GAP;
			el.scrollLeft = cloneCount * itemWidth.current;
		});
	}, [viewMode, items.length, cloneCount]);

	if (!items.length) return null;

	const clonesBefore = items.slice(-cloneCount);
	const clonesAfter = items.slice(0, cloneCount);

	const onInfiniteScroll = () => {
		if (adjusting.current) return;
		const el = scrollRef.current;
		const iw = itemWidth.current;
		if (!el || !iw) return;
		const cloneWidth = cloneCount * iw;
		const realWidth = items.length * iw;
		if (el.scrollLeft < cloneWidth) {
			adjusting.current = true;
			el.scrollLeft += realWidth;
			requestAnimationFrame(() => { adjusting.current = false; });
		} else if (el.scrollLeft >= cloneWidth + realWidth) {
			adjusting.current = true;
			el.scrollLeft -= realWidth;
			requestAnimationFrame(() => { adjusting.current = false; });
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
			if (t < 1) rafId.current = requestAnimationFrame(step);
		};
		rafId.current = requestAnimationFrame(step);
	};

	const scroll = (dir: "left" | "right") => {
		const el = scrollRef.current;
		const iw = itemWidth.current;
		if (!el || !iw) return;
		const cloneWidth = cloneCount * iw;
		const realWidth = items.length * iw;
		let target = el.scrollLeft + (dir === "left" ? -700 : 700);
		if (target < cloneWidth) target += realWidth;
		else if (target >= cloneWidth + realWidth) target -= realWidth;
		animateTo(el, target);
	};

	const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
		const el = scrollRef.current;
		if (!el) return;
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

	const header = (
		<div className="mb-4 flex items-center gap-2.5">
			{badge && (
				<Badge
					className="rounded border border-white/20 bg-white/10 text-[10px] uppercase tracking-wide backdrop-blur-md"
					variant={badgeVariantMap[badgeVariant]}
				>
					{badge}
				</Badge>
			)}
			<h2 className="font-semibold text-base text-foreground">{title}</h2>
			{href && (
				<Link
					className="ml-auto flex items-center gap-0.5 text-foreground/50 text-xs hover:text-foreground hover:underline"
					to={href as "/tools"}
				>
					View all <ChevronRight className="h-3 w-3" />
				</Link>
			)}
		</div>
	);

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
					variant="outline"
					size="icon-sm"
					className="absolute -left-4 top-1/2 z-10 -translate-y-1/2 rounded-full opacity-0 shadow-sm transition-opacity group-hover/row:opacity-100"
					onClick={() => scroll("left")}
				>
					<ChevronLeft className="h-4 w-4 text-foreground" />
				</Button>
				<div
					ref={scrollRef}
					className="flex gap-4 overflow-x-auto pb-3"
					onClickCapture={onClickCapture}
					onMouseDown={onMouseDown}
					onScroll={onInfiniteScroll}
					style={{ scrollbarWidth: "none", cursor: "grab" }}
				>
					{clonesBefore.map((e, i) => (
						<DiscoveryCard entry={e} key={`b${i}`} rank={ranked ? items.length - cloneCount + i + 1 : undefined} />
					))}
					{items.map((e, i) => (
						<DiscoveryCard entry={e} key={e._id} rank={ranked ? i + 1 : undefined} />
					))}
					{clonesAfter.map((e, i) => (
						<DiscoveryCard entry={e} key={`a${i}`} rank={ranked ? i + 1 : undefined} />
					))}
				</div>
				<Button
					aria-label="Scroll right"
					variant="outline"
					size="icon-sm"
					className="absolute -right-4 top-1/2 z-10 -translate-y-1/2 rounded-full opacity-0 shadow-sm transition-opacity group-hover/row:opacity-100"
					onClick={() => scroll("right")}
				>
					<ChevronRight className="h-4 w-4 text-foreground" />
				</Button>
			</div>
		</section>
	);
}
