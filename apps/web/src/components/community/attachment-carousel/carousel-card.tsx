"use client";

/*
 * One photo or video of the carousel. Adapted from Bencho's Carousel block
 * (MIT, Lorenzo Cabra, https://github.com/cabralorenzo/bencho, see LICENSE in
 * this folder), without its 3D lean: the card stays flat and straight under
 * the pointer.
 */

import type { CarouselPhoto } from "./carousel-geometry";
import { isMoving } from "./carousel-geometry";
import { MovingPicture } from "./moving-picture";

export function CarouselCard({
	eager = false,
	imageRef,
	onBroken,
	photo,
	playing = false,
}: {
	/** Load the picture at once: the first one of the first story on screen. */
	eager?: boolean;
	/** Lets the viewer grow out of this picture when it opens. */
	imageRef?: (node: HTMLImageElement | null) => void;
	/** The picture failed to load, so the stack can leave it out. */
	onBroken?: () => void;
	photo: CarouselPhoto;
	/** A video or an embed plays, muted and looped: on screen and in front. */
	playing?: boolean;
}) {
	return (
		<div className="un-car-card">
			{isMoving(photo) ? (
				<MovingPicture photo={photo} playing={playing} />
			) : (
				// biome-ignore lint/performance/noImgElement lint/a11y/noNoninteractiveElementInteractions: feed photos are served from the public bucket on its own domain, and onError only drops a picture that fails to load
				<img
					alt={photo.alt}
					className="un-car-photo"
					decoding="async"
					draggable={false}
					height={photo.height || undefined}
					loading={eager ? "eager" : "lazy"}
					onError={onBroken}
					ref={imageRef}
					src={photo.url}
					width={photo.width || undefined}
				/>
			)}
		</div>
	);
}
