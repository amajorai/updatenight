"use client";

/*
 * One photo or video of the carousel. Adapted from Bencho's Carousel block
 * (MIT, Lorenzo Cabra, https://github.com/cabralorenzo/bencho, see LICENSE in
 * this folder), without its 3D lean: the card stays flat and straight under
 * the pointer.
 */

import { getImageProps } from "next/image";
import type { CSSProperties } from "react";
import { useCallback, useState } from "react";
import type { CarouselPhoto } from "./carousel-geometry";
import {
	canResize,
	FALLBACK_RATIO,
	isMoving,
	photoSizes,
} from "./carousel-geometry";
import { MovingPicture } from "./moving-picture";
import { useEarlyFailure } from "./use-early-failure";

/** The picture in the widths the card needs, or nothing when it stays as it is. */
export function smallerCopies(url: string, sizes: string): string | undefined {
	return canResize(url)
		? getImageProps({ alt: "", fill: true, sizes, src: url }).props.srcSet
		: undefined;
}

export function CarouselCard({
	eager = false,
	imageRef,
	inRing = false,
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
	/** The card is one of a ring, so narrower than the column. */
	inRing?: boolean;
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
	// When the smaller copies fail, the original picture gets its turn.
	const [original, setOriginal] = useState(false);
	const sized = photo.width > 0 && photo.height > 0;
	// A shape read from the picture must not pick another copy to load.
	const sizes = photoSizes(sized ? ratio : FALLBACK_RATIO, inRing);
	const srcSet =
		original || isMoving(photo) ? undefined : smallerCopies(photo.url, sizes);
	const fail = () => (srcSet ? setOriginal(true) : onBroken?.());
	const checkEarly = useEarlyFailure(fail);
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
			checkEarly(node);
			if (node?.complete) {
				read(node);
			}
		},
		[checkEarly, imageRef, read]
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
					onError={fail}
					onLoad={(event) => read(event.currentTarget)}
					ref={attach}
					sizes={srcSet ? sizes : undefined}
					src={photo.url}
					srcSet={srcSet}
					width={photo.width || undefined}
				/>
			)}
		</div>
	);
}
