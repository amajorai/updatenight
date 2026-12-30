"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { useCallback, useState } from "react";
import {
	MediaLightbox,
	useViewerHandle,
	type ViewerHandle,
	ViewerTrigger,
} from "@/src/components/media-lightbox/media-lightbox";
import {
	feedItemId,
	feedViewerItems,
} from "@/src/components/media-lightbox/viewer-items";
import { smallerCopies } from "../attachment-carousel/carousel-card";
import { photoAlt } from "../attachment-carousel/carousel-geometry";
import { useEarlyFailure } from "../attachment-carousel/use-early-failure";

/** A photo as the grid draws it. */
export interface GridPhoto {
	alt: string;
	height: number;
	url: string;
	width: number;
}

/** A tile is half of the post column, which is 700px at its widest. */
const TILE_SIZES = "(min-width: 700px) 350px, 50vw";

/** The picture of a tile, cut to fill it. */
function TilePhoto({
	imageRef,
	onBroken,
	photo,
}: {
	/** Lets the viewer grow out of this picture when it opens. */
	imageRef: (node: HTMLImageElement | null) => void;
	onBroken: () => void;
	photo: GridPhoto;
}) {
	// When the smaller copies fail, the original picture gets its turn.
	const [original, setOriginal] = useState(false);
	const srcSet = original ? undefined : smallerCopies(photo.url, TILE_SIZES);
	const fail = () => (srcSet ? setOriginal(true) : onBroken());
	const checkEarly = useEarlyFailure(fail);
	const attach = useCallback(
		(node: HTMLImageElement | null) => {
			imageRef(node);
			checkEarly(node);
		},
		[checkEarly, imageRef]
	);
	return (
		// biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: feed photos are served from the public bucket on its own domain; onError only drops a picture that fails to load
		<img
			alt={photo.alt}
			className="absolute inset-0 size-full object-cover"
			decoding="async"
			draggable={false}
			height={photo.height || undefined}
			loading="lazy"
			onError={fail}
			ref={attach}
			sizes={srcSet ? TILE_SIZES : undefined}
			src={photo.url}
			srcSet={srcSet}
			width={photo.width || undefined}
		/>
	);
}

function Tile({
	handle,
	index,
	onBroken,
	photo,
	tall,
}: {
	handle: ViewerHandle;
	index: number;
	onBroken: () => void;
	photo: GridPhoto;
	/** The first of three takes the whole left side. */
	tall: boolean;
}) {
	return (
		<ViewerTrigger
			className={cn(
				"relative min-h-0 min-w-0 overflow-hidden bg-frame",
				tall && "row-span-2"
			)}
			handle={handle}
			itemId={feedItemId(index)}
		>
			{({ imageRef }) => (
				<TilePhoto imageRef={imageRef} onBroken={onBroken} photo={photo} />
			)}
		</ViewerTrigger>
	);
}

/**
 * Two to four photos of a post side by side, in the order the author gave:
 * two halves, one large and two small, or two rows of two. The box has its
 * height before anything loads, so the feed does not move. A tile shows the
 * middle of its photo; a click opens the whole one in the site's viewer.
 */
export function PostPhotoGrid({
	author,
	photos,
}: {
	/** The author's name, for the description of photos that have none. */
	author: string;
	photos: GridPhoto[];
}) {
	const handle = useViewerHandle();
	// A photo that fails to load leaves the grid, and the rest take its place.
	const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
	const kept = photos.filter((photo) => !broken.has(photo.url));
	const count = kept.length;
	if (count === 0) {
		return null;
	}
	const described = kept.map((photo, index) => ({
		...photo,
		alt: photoAlt(photo.alt, index, count, author),
	}));
	return (
		<div className="max-w-[53rem]">
			<div
				className={cn(
					"grid aspect-video max-h-[min(30rem,72svh)] w-full gap-1 overflow-hidden rounded-xl",
					count > 1 && "grid-cols-2",
					count > 2 && "grid-rows-2"
				)}
			>
				{described.map((photo, index) => (
					<Tile
						handle={handle}
						index={index}
						key={photo.url}
						onBroken={() =>
							setBroken((current) => new Set(current).add(photo.url))
						}
						photo={photo}
						tall={count === 3 && index === 0}
					/>
				))}
			</div>
			<MediaLightbox
				handle={handle}
				items={feedViewerItems(
					described,
					kept.map((photo) => photo.alt)
				)}
			/>
		</div>
	);
}
