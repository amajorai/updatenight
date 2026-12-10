"use client";

/*
 * One photo or video of the carousel. Adapted from Bencho's Carousel block
 * (MIT, Lorenzo Cabra, https://github.com/cabralorenzo/bencho, see LICENSE in
 * this folder), without its 3D lean: the card stays flat and straight under
 * the pointer.
 */

import type { CSSProperties } from "react";
import { useCallback } from "react";
import type { CarouselPhoto } from "./carousel-geometry";
import { isMoving } from "./carousel-geometry";
import { MovingPicture } from "./moving-picture";

export function CarouselCard({
	eager = false,
	imageRef,
	onBroken,
	onMeasure,
	photo,
	playing = false,
	ratio,
}: {
	/** Load the picture at once: the first one of the first story on screen. */
	eager?: boolean;
	/** Lets the viewer grow out of this picture when it opens. */
	imageRef?: (node: HTMLImageElement | null) => void;
	/** The picture failed to load, so the stack can leave it out. */
	onBroken?: () => void;
	/** The picture loaded with no size given: its own shape, width over height. */
	onMeasure?: (ratio: number) => void;
	photo: CarouselPhoto;
	/** A video or an embed plays, muted and looped: on screen and in front. */
	playing?: boolean;
	/** The picture's own shape: the card takes it, so nothing is cut. */
	ratio: number;
}) {
	const shape = { "--un-car-own": ratio } as CSSProperties;
	const sized = photo.width > 0 && photo.height > 0;
	const read = useCallback(
		(img: HTMLImageElement) => {
			if (!sized && img.naturalHeight > 0) {
				onMeasure?.(img.naturalWidth / img.naturalHeight);
			}
		},
		[onMeasure, sized]
	);
	// A picture already in the cache can load before the page wakes up, with
	// no load event to hear, so its shape is also read when it mounts.
	const attach = useCallback(
		(node: HTMLImageElement | null) => {
			imageRef?.(node);
			if (node?.complete) {
				read(node);
			}
		},
		[imageRef, read]
	);
	return (
		<div className="un-car-card" style={shape}>
			{isMoving(photo) ? (
				<MovingPicture photo={photo} playing={playing} />
			) : (
				// biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: feed photos are served from the public bucket on its own domain; onError only drops a picture that fails to load and onLoad only reads its shape
				<img
					alt={photo.alt}
					className="un-car-photo"
					decoding="async"
					draggable={false}
					height={photo.height || undefined}
					loading={eager ? "eager" : "lazy"}
					onError={onBroken}
					onLoad={(event) => read(event.currentTarget)}
					ref={attach}
					src={photo.url}
					width={photo.width || undefined}
				/>
			)}
		</div>
	);
}
