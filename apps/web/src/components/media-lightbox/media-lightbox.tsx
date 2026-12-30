"use client";

/*
 * The one viewer for pictures, screenshots and video on the site, built on
 * ramka (https://ramka.dev, MIT): zoom, swipe, pull down to close, the
 * keyboard, and a morph from the thumbnail that is a plain fade when the
 * reader asks for less motion. ramka ships no look and no words, so the
 * look is in media-lightbox.css and the words are here.
 *
 * Usage: make a handle with `useViewerHandle()`, wrap each thumbnail in
 * `<ViewerTrigger handle itemId>` (or call `handle.open(id)` from your own
 * control), and render one `<MediaLightbox handle items />` beside them.
 */

// biome-ignore lint/performance/noNamespaceImport: ramka documents its parts as a namespace (Lightbox.Root, Lightbox.Slide)
import * as Lightbox from "@ramka/react/lightbox";
import { useBackStep } from "@updatenight/ui/hooks/use-back-step";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import {
	ChevronLeft,
	ChevronRight,
	Play,
	X,
	ZoomIn,
	ZoomOut,
} from "lucide-react";
import type { ComponentProps } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import "./media-lightbox.css";
import {
	counterLabel,
	showThumbnails,
	slidesLabel,
	thumbnailLabel,
	thumbOf,
	type ViewerItem,
	viewerLabel,
	viewerSize,
} from "./viewer-items";

export type ViewerHandle = ReturnType<typeof Lightbox.createHandle>;

/** A handle that stays the same for the life of the component. */
export function useViewerHandle(): ViewerHandle {
	const [handle] = useState(() => Lightbox.createHandle());
	return handle;
}

/**
 * A thumbnail that opens the viewer at one item. Give the picture the
 * `imageRef` it hands to its children so the viewer can grow out of it.
 */
export function ViewerTrigger({
	className,
	...props
}: ComponentProps<typeof Lightbox.Trigger>) {
	return (
		<Lightbox.Trigger
			className={className ? `un-lb-trigger ${className}` : "un-lb-trigger"}
			{...props}
		/>
	);
}

function ViewerVideo({ active, item }: { active: boolean; item: ViewerItem }) {
	const video = useRef<HTMLVideoElement | null>(null);
	// A video that is swiped away from stops, so nothing plays out of sight.
	useEffect(() => {
		if (!active) {
			video.current?.pause();
		}
	}, [active]);
	return (
		// biome-ignore lint/a11y/useMediaCaption: the posts carry no caption tracks
		<video
			aria-label={item.alt || undefined}
			className="un-lb-video"
			controls
			playsInline
			poster={item.poster}
			preload="metadata"
			ref={video}
			src={item.src}
		/>
	);
}

function ViewerEmbed({ item }: { item: ViewerItem }) {
	return (
		<iframe
			allow="encrypted-media; fullscreen; picture-in-picture"
			allowFullScreen
			className="un-lb-embed"
			referrerPolicy="strict-origin-when-cross-origin"
			src={item.src}
			title={item.alt || "Video"}
		/>
	);
}

function Slide({
	index,
	item,
	thumbs,
	total,
}: {
	index: number;
	item: ViewerItem;
	thumbs: boolean;
	total: number;
}) {
	// Feed photos arrive without a stored size, and a carousel slide whose
	// thumbnail has not loaded has none either, so the picture's own size wins
	// once the file is here. Until then the stored size, or 16:9, holds the box.
	const [measured, setMeasured] = useState<{
		height: number;
		width: number;
	} | null>(null);
	// Read the size now when the file came from cache (no load event), and on
	// load otherwise.
	const measure = useCallback((img: HTMLImageElement | null) => {
		if (!img) {
			return;
		}
		const read = () => {
			if (img.naturalWidth > 0 && img.naturalHeight > 0) {
				setMeasured((last) =>
					last?.width === img.naturalWidth && last.height === img.naturalHeight
						? last
						: { height: img.naturalHeight, width: img.naturalWidth }
				);
			}
		};
		if (img.complete) {
			read();
		}
		img.addEventListener("load", read);
		return () => img.removeEventListener("load", read);
	}, []);
	const size = measured ?? viewerSize(item);
	return (
		<Lightbox.Slide className="un-lb-slide">
			<Lightbox.Item
				aria-label={
					thumbs ? undefined : (counterLabel(index + 1, total) ?? undefined)
				}
				aria-roledescription={total > 1 ? "slide" : undefined}
				caption={item.caption}
				index={index}
				itemId={item.id}
			>
				{({ active }: { active: boolean }) =>
					item.kind === "image" ? (
						<Lightbox.Zoom className="un-lb-zoom" maxZoom={6}>
							<Lightbox.Media className="un-lb-media" {...size}>
								{/* biome-ignore lint/performance/noImgElement: the viewer shows the original file at full size, which is what zoom needs; the pictures come from the public bucket and the catalog on their own domains */}
								<img
									alt={item.alt}
									draggable={false}
									height={size.height}
									ref={measure}
									src={item.src}
									width={size.width}
								/>
							</Lightbox.Media>
						</Lightbox.Zoom>
					) : (
						<div className="un-lb-stage">
							<Lightbox.Media className="un-lb-media" {...size}>
								{item.kind === "video" ? (
									<ViewerVideo active={active} item={item} />
								) : (
									// Only the item on show holds a player, so a swiped-away
									// video is not left playing behind it.
									active && <ViewerEmbed item={item} />
								)}
							</Lightbox.Media>
						</div>
					)
				}
			</Lightbox.Item>
		</Lightbox.Slide>
	);
}

/** Room between the picture and the caption's first line. */
const CHROME_GAP_PX = 16;

/**
 * Hands the room the caption, counter and thumbnails need to the viewer as
 * `--un-lb-chrome`: their height plus 16 px, or 0 when none of them shows
 * (one item with no caption). The media sits above that row, so a caption
 * that wraps pushes the picture up instead of lying on it.
 */
function measureChrome(bottom: HTMLDivElement | null) {
	const content = bottom?.closest<HTMLElement>(".un-lb-content");
	if (!(bottom && content) || typeof ResizeObserver === "undefined") {
		return;
	}
	const write = () => {
		const shows = Array.from(bottom.children).some(
			(child) => child instanceof HTMLElement && child.offsetHeight > 0
		);
		const room = shows ? bottom.offsetHeight + CHROME_GAP_PX : 0;
		content.style.setProperty("--un-lb-chrome", `${room}px`);
	};
	write();
	const observer = new ResizeObserver(write);
	observer.observe(bottom);
	return () => {
		observer.disconnect();
		content.style.removeProperty("--un-lb-chrome");
	};
}

function ThumbnailRow({ items }: { items: readonly ViewerItem[] }) {
	return (
		<Lightbox.ThumbnailGroup aria-label="Thumbnails" className="un-lb-thumbs">
			{items.map((item, index) => {
				const thumb = thumbOf(item);
				return (
					<Lightbox.Thumbnail
						aria-label={thumbnailLabel(index, items.length)}
						className="un-lb-thumb"
						index={index}
						key={item.id}
					>
						{thumb ? (
							// biome-ignore lint/performance/noImgElement: a 56 px preview of the same file the page shows
							<img
								alt=""
								draggable={false}
								height={56}
								src={thumb}
								width={56}
							/>
						) : (
							<Play aria-hidden="true" className="un-lb-thumb-play" />
						)}
					</Lightbox.Thumbnail>
				);
			})}
		</Lightbox.ThumbnailGroup>
	);
}

/** On a phone, Back closes the viewer and stays on the page. */
function useViewerBackStep(handle: ViewerHandle) {
	const phone = useIsPhone();
	const [open, setOpen] = useState(false);
	const shown = useRef<string>(undefined);
	const change = useCallback(
		(next: boolean) => {
			if (next) {
				handle.open(shown.current);
			} else {
				handle.close();
			}
		},
		[handle]
	);
	useBackStep(phone, open, change);
	const onValueChange = useCallback((id: string) => {
		shown.current = id;
	}, []);
	return { onOpenChange: setOpen, onValueChange };
}

/** The viewer. Renders nothing until it is opened from its handle. */
export function MediaLightbox({
	handle,
	items,
	onOpen,
}: {
	handle: ViewerHandle;
	items: readonly ViewerItem[];
	/** Told when the viewer opens. */
	onOpen?: () => void;
}) {
	const { onOpenChange, onValueChange } = useViewerBackStep(handle);
	if (items.length === 0) {
		return null;
	}
	const total = items.length;
	const thumbs = showThumbnails(total);
	const zoomable = items.some((item) => item.kind === "image");
	return (
		<Lightbox.Root
			handle={handle}
			onOpenChange={(open) => {
				onOpenChange(open);
				if (open) {
					onOpen?.();
				}
			}}
			onValueChange={onValueChange}
			viewTransition="snappy"
		>
			{/* The viewer is dark in light mode too, so it takes the dark tokens. */}
			<Lightbox.Portal className="un-lb-portal dark">
				<Lightbox.Backdrop className="un-lb-backdrop" />
				<Lightbox.Content
					aria-label={viewerLabel(items)}
					className="un-lb-content"
					data-thumbs={thumbs ? "" : undefined}
				>
					<div className="un-lb-top">
						{zoomable && (
							<>
								<Lightbox.ZoomOut
									aria-label="Zoom out"
									className="un-lb-button un-lb-zoom-button"
								>
									<ZoomOut aria-hidden="true" />
								</Lightbox.ZoomOut>
								<Lightbox.ZoomIn
									aria-label="Zoom in"
									className="un-lb-button un-lb-zoom-button"
								>
									<ZoomIn aria-hidden="true" />
								</Lightbox.ZoomIn>
							</>
						)}
						<Lightbox.Close aria-label="Close" className="un-lb-button">
							<X aria-hidden="true" />
						</Lightbox.Close>
					</div>

					<Lightbox.Slides
						aria-label={slidesLabel(items)}
						aria-roledescription={total > 1 ? "carousel" : undefined}
						className="un-lb-slides"
					>
						{items.map((item, index) => (
							<Slide
								index={index}
								item={item}
								key={item.id}
								thumbs={thumbs}
								total={total}
							/>
						))}
					</Lightbox.Slides>

					{total > 1 && (
						<>
							<Lightbox.Previous
								aria-label="Previous"
								className="un-lb-button un-lb-arrow un-lb-previous"
							>
								<ChevronLeft aria-hidden="true" />
							</Lightbox.Previous>
							<Lightbox.Next
								aria-label="Next"
								className="un-lb-button un-lb-arrow un-lb-next"
							>
								<ChevronRight aria-hidden="true" />
							</Lightbox.Next>
						</>
					)}

					<div className="un-lb-bottom" ref={measureChrome}>
						<Lightbox.Caption className="un-lb-caption" />
						{total > 1 && (
							<Lightbox.Counter className="un-lb-counter">
								{({
									current,
									total: count,
								}: {
									current: number;
									total: number;
								}) => counterLabel(current, count)}
							</Lightbox.Counter>
						)}
						{thumbs && <ThumbnailRow items={items} />}
					</div>
				</Lightbox.Content>
			</Lightbox.Portal>
		</Lightbox.Root>
	);
}
