"use client";

/*
 * Every picture and video of a story or a catalog entry, on top of its page:
 * one at a time, with a swipe, arrows and dots. A video plays muted while it
 * is in front and on screen; a picture opens whole in the site's viewer.
 */

import { Button } from "@updatenight/ui/components/button";
import {
	Carousel,
	type CarouselApi,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "@updatenight/ui/components/carousel";
import { StepPlayer } from "@updatenight/ui/components/step-player";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	useInView,
	useReducedMotion,
} from "@/src/components/community/attachment-carousel/carousel-motion";
import {
	MediaLightbox,
	useViewerHandle,
} from "@/src/components/media-lightbox/media-lightbox";
import {
	counterLabel,
	feedViewerItems,
} from "@/src/components/media-lightbox/viewer-items";
import type { StackMedia } from "@/src/lib/media";
import { DOTS_MAX, isMovingPiece, shownPieces } from "./gallery-pieces";
import { GallerySlide } from "./gallery-slide";

interface Size {
	height: number;
	width: number;
}

const ARROW =
	"disabled:!opacity-0 top-1/2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover/carousel:opacity-100";
const PLAYER_CONTROLS = '[data-slot="video-player-controls"]';

/** The bar of a video is dragged to seek, not to turn the gallery. */
function onPlayerControls(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest(PLAYER_CONTROLS) !== null;
}

function inSlide(target: EventTarget | null): boolean {
	return (
		target instanceof Element &&
		target.closest('[data-slot="carousel-item"]') !== null
	);
}

const CAROUSEL_OPTIONS = {
	watchDrag: (_api: unknown, event: MouseEvent | TouchEvent) =>
		!onPlayerControls(event.target),
};

/** "3 of 24" between two buttons, for more pieces than there is room for dots. */
function Counter({
	count,
	index,
	onIndexChange,
}: {
	count: number;
	index: number;
	onIndexChange: (index: number) => void;
}) {
	return (
		<div className="mt-4 flex items-center justify-center gap-3">
			<Button
				aria-label="Show the previous one"
				className="rounded-full"
				disabled={index === 0}
				onClick={() => onIndexChange(index - 1)}
				size="icon-sm"
				variant="outline"
			>
				<ChevronLeft aria-hidden="true" />
			</Button>
			<span
				aria-live="polite"
				className="min-w-16 text-center text-[14px] text-foreground/60 tabular-nums"
			>
				{counterLabel(index + 1, count)}
			</span>
			<Button
				aria-label="Show the next one"
				className="rounded-full"
				disabled={index >= count - 1}
				onClick={() => onIndexChange(index + 1)}
				size="icon-sm"
				variant="outline"
			>
				<ChevronRight aria-hidden="true" />
			</Button>
		</div>
	);
}

export function MediaGallery({
	fallback = null,
	frameClassName,
	media,
	name,
	playerSurface,
}: {
	/** Stands in its place when nothing of `media` can be shown. */
	fallback?: ReactNode;
	/** Wraps the pictures (not the dots), e.g. a ring and a shadow. */
	frameClassName?: string;
	media: readonly StackMedia[];
	/** What the pictures are of, to name the gallery. */
	name: string;
	/** The colour of the dots' pill, when the gallery sits on a grey frame. */
	playerSurface?: string;
}) {
	const handle = useViewerHandle();
	const still = useReducedMotion();
	const root = useRef<HTMLDivElement>(null);
	const inView = useInView(root);
	const [api, setApi] = useState<CarouselApi>();
	const [selected, setSelected] = useState(0);
	const [failed, setFailed] = useState<readonly string[]>([]);
	// The keyboard is on a slide: moving on would take the focus away with it.
	const [held, setHeld] = useState(false);
	// The viewer has a thumbnail of every picture, so then they all load, and
	// one whose file is gone leaves both.
	const [viewed, setViewed] = useState(false);
	const [sizes, setSizes] = useState<Readonly<Record<string, Size>>>({});

	const pieces = useMemo(() => shownPieces(media, failed), [media, failed]);
	// Named by its file, so one that leaves does not move the reader on.
	const items = useMemo(
		() =>
			feedViewerItems(
				pieces.map((piece) => ({ ...piece, ...sizes[piece.url] })),
				[]
			).map((item, index) => ({ ...item, id: pieces[index]?.url ?? item.id })),
		[pieces, sizes]
	);
	const current = Math.max(0, Math.min(selected, pieces.length - 1));

	const onFail = useCallback((url: string) => {
		setFailed((known) => (known.includes(url) ? known : [...known, url]));
	}, []);
	const onSize = useCallback((url: string, size: Size) => {
		setSizes((known) => (known[url] ? known : { ...known, [url]: size }));
	}, []);

	useEffect(() => {
		if (!api) {
			return;
		}
		const follow = () => setSelected(api.selectedScrollSnap());
		follow();
		api.on("select", follow);
		// A slide can go away while the page is open (its file failed).
		api.on("reInit", follow);
		return () => {
			api.off("select", follow);
			api.off("reInit", follow);
		};
	}, [api]);

	// The row takes the height of the slide on show and eases to the next one's.
	const slides = useRef<(HTMLDivElement | null)[]>([]);
	const [height, setHeight] = useState<number>();
	const currentUrl = pieces[current]?.url;
	useEffect(() => {
		const slide = currentUrl ? slides.current[current] : null;
		if (!slide) {
			return;
		}
		const measure = () => {
			// A page that is still arriving is hidden, and a hidden slide has no
			// height: taking that would shut the row and ease it open again.
			if (slide.offsetHeight > 0) {
				setHeight(slide.offsetHeight);
			}
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(slide);
		return () => observer.disconnect();
	}, [current, currentUrl]);

	// The slide that held the focus is out of reach once it is gone, and the
	// next arrow key with it, so the focus goes along.
	const byKey = useRef(false);
	useEffect(() => {
		if (byKey.current && currentUrl) {
			byKey.current = false;
			slides.current[current]
				?.querySelector<HTMLElement>("button, video")
				?.focus({ preventScroll: true });
		}
	}, [current, currentUrl]);

	if (pieces.length === 0) {
		return fallback;
	}

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		// In a video's own bar the arrow keys seek.
		if (onPlayerControls(event.target)) {
			return;
		}
		const back = event.key === "ArrowLeft";
		if (!(back || event.key === "ArrowRight")) {
			return;
		}
		event.preventDefault();
		if (back ? !api?.canScrollPrev() : !api?.canScrollNext()) {
			return;
		}
		if (inSlide(event.target)) {
			byKey.current = true;
			event.currentTarget.focus({ preventScroll: true });
		}
		if (back) {
			api?.scrollPrev();
		} else {
			api?.scrollNext();
		}
	};
	const show = (index: number) => api?.scrollTo(index);
	const several = pieces.length > 1;

	return (
		<div className="group/carousel" ref={root}>
			<Carousel
				aria-label={`Pictures and videos: ${name}`}
				className={cn("outline-none", frameClassName)}
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget)) {
						setHeld(false);
					}
				}}
				onFocus={(event) => setHeld(event.target.matches(":focus-visible"))}
				onKeyDownCapture={onKeyDown}
				opts={CAROUSEL_OPTIONS}
				role="region"
				setApi={setApi}
				tabIndex={-1}
			>
				<CarouselContent
					className="items-start transition-[height] duration-300 ease-out motion-reduce:transition-none"
					style={height === undefined ? undefined : { height }}
				>
					{pieces.map((piece, index) => (
						<CarouselItem
							// Only the slide on show gives the row its height, so the
							// row is right before the first measure too.
							className={index === current ? undefined : "h-0"}
							inert={index !== current}
							key={piece.url}
						>
							<div
								className="overflow-hidden bg-frame"
								ref={(node) => {
									slides.current[index] = node;
								}}
							>
								<GallerySlide
									active={inView && index === current}
									autoPlay={!still}
									eager={viewed || index === 0}
									handle={handle}
									itemId={piece.url}
									onFail={onFail}
									onSize={onSize}
									piece={piece}
								/>
							</div>
						</CarouselItem>
					))}
				</CarouselContent>
				{several && (
					<>
						<CarouselPrevious className={cn(ARROW, "left-3")} />
						<CarouselNext className={cn(ARROW, "right-3")} />
					</>
				)}
			</Carousel>
			{several && pieces.length <= DOTS_MAX && (
				<StepPlayer
					className="mt-4"
					count={pieces.length}
					index={current}
					labelFor={(index) =>
						`Show ${isMovingPiece(pieces[index]) ? "video" : "picture"} ${index + 1}`
					}
					onIndexChange={show}
					pace={5}
					paused={held || !inView || isMovingPiece(pieces[current])}
					surface={playerSurface}
				/>
			)}
			{pieces.length > DOTS_MAX && (
				<Counter count={pieces.length} index={current} onIndexChange={show} />
			)}
			<MediaLightbox
				handle={handle}
				items={items}
				onOpen={() => setViewed(true)}
			/>
		</div>
	);
}
