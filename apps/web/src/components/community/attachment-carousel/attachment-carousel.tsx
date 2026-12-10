"use client";

/*
 * The photos of a feed post. Adapted from Bencho's Carousel block
 * (https://github.com/cabralorenzo/bencho, blocks/carousel).
 * Copyright (c) 2026 Lorenzo Cabra. MIT License: permission is granted, free
 * of charge, to use, copy, modify, merge, publish and distribute it, provided
 * the copyright notice and the permission notice in LICENSE (in this folder)
 * are kept with all copies or substantial portions.
 *
 * One photo or video stands on its own, the full width of the post column.
 * Two to six stand on a turntable. Either way the frame takes its shape from
 * the first one before it loads, and a click on the one in front opens it
 * whole in the site's one viewer (components/media-lightbox). A video plays
 * muted while it is on screen and in front, and with its own controls once
 * opened.
 */

import type { CSSProperties } from "react";
import { useRef, useState } from "react";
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
import "./attachment-carousel.css";
import { CarouselCard } from "./carousel-card";
import {
	type CarouselPhoto,
	frameRatio,
	isMoving,
	photoAlt,
} from "./carousel-geometry";
import { useInView, useReducedMotion } from "./carousel-motion";
import { CarouselRing } from "./carousel-ring";

function SinglePhoto({
	eager,
	handle,
	onBroken,
	photo,
}: {
	eager: boolean;
	handle: ViewerHandle;
	onBroken: () => void;
	photo: CarouselPhoto;
}) {
	const still = useReducedMotion();
	const button = useRef<HTMLButtonElement | null>(null);
	const inView = useInView(button);
	return (
		<ViewerTrigger
			className="un-car-single"
			handle={handle}
			itemId={feedItemId(0)}
			ref={button}
		>
			{({ imageRef }) => (
				<CarouselCard
					asleep={!inView}
					eager={eager}
					imageRef={isMoving(photo) ? undefined : imageRef}
					onBroken={onBroken}
					photo={photo}
					playing={inView && !still}
					still={still}
				/>
			)}
		</ViewerTrigger>
	);
}

export function AttachmentCarousel({
	author,
	eager = false,
	photos,
}: {
	/** The author's name, for the description of photos that have none. */
	author: string;
	/** Load the first picture at once, for a post that is on screen first. */
	eager?: boolean;
	/** Photos, videos or both, first one first. */
	photos: CarouselPhoto[];
}) {
	const handle = useViewerHandle();
	// A picture that fails to load leaves the stack, rather than an empty
	// frame or a broken-image mark.
	const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
	const drop = (url: string) => () =>
		setBroken((current) => new Set(current).add(url));
	const kept = photos.filter((photo) => !broken.has(photo.url));
	const count = kept.length;
	const described = kept.map((photo, index) => ({
		...photo,
		alt: photoAlt(photo.alt, index, count, author),
	}));
	const first = described[0];
	if (!first) {
		return null;
	}
	const moving = described.some(isMoving);
	const frame = {
		"--un-car-ratio": frameRatio(first.width, first.height),
	} as CSSProperties;

	return (
		<div className="un-car" style={frame}>
			{count === 1 ? (
				<SinglePhoto
					eager={eager}
					handle={handle}
					onBroken={drop(first.url)}
					photo={first}
				/>
			) : (
				<CarouselRing
					eager={eager}
					label={`${moving ? "Photos and videos" : "Photos"} from ${author}`}
					onBroken={(url) => drop(url)()}
					onOpen={(index) => handle.open(feedItemId(index))}
					photos={described}
				/>
			)}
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
