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
 * Two to six stand on a ring, like Ryu's chat carousel. Every picture keeps
 * its own shape and is never cut: they share one box, as tall as the tallest
 * (no taller than 4:5, and no taller than the feed's tallest picture: see
 * --un-car-max-h in the style sheet), worked out before they load. A click
 * on the one in front opens it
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
	boxRatio,
	type CarouselPhoto,
	FALLBACK_RATIO,
	isMoving,
	photoAlt,
	photoRatio,
} from "./carousel-geometry";
import { useInView, useReducedMotion } from "./carousel-motion";
import { CarouselRing } from "./carousel-ring";

function SinglePhoto({
	eager,
	handle,
	onBroken,
	onMeasure,
	photo,
	ratio,
}: {
	eager: boolean;
	handle: ViewerHandle;
	onBroken: () => void;
	onMeasure: (ratio: number) => void;
	photo: CarouselPhoto;
	ratio: number;
}) {
	const shape = { "--un-car-own": ratio } as CSSProperties;
	const still = useReducedMotion();
	const button = useRef<HTMLButtonElement | null>(null);
	const inView = useInView(button);
	return (
		<ViewerTrigger
			className="un-car-single"
			handle={handle}
			itemId={feedItemId(0)}
			ref={button}
			style={shape}
		>
			{({ imageRef }) => (
				<CarouselCard
					eager={eager}
					imageRef={isMoving(photo) ? undefined : imageRef}
					onBroken={onBroken}
					onMeasure={onMeasure}
					photo={photo}
					playing={inView && !still}
					ratio={ratio}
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
	// The shape of a picture that came with no size, read once it loads.
	const [measured, setMeasured] = useState<Readonly<Record<string, number>>>(
		{}
	);
	const measure = (url: string, ratio: number) =>
		setMeasured((current) =>
			current[url] === ratio ? current : { ...current, [url]: ratio }
		);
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
	const ratios = described.map(
		(photo) =>
			photoRatio(photo.width, photo.height) ??
			measured[photo.url] ??
			FALLBACK_RATIO
	);
	const frame = { "--un-car-ratio": boxRatio(ratios) } as CSSProperties;

	return (
		<div className="un-car" style={frame}>
			{count === 1 ? (
				<SinglePhoto
					eager={eager}
					handle={handle}
					onBroken={drop(first.url)}
					onMeasure={(ratio) => measure(first.url, ratio)}
					photo={first}
					ratio={ratios[0] ?? FALLBACK_RATIO}
				/>
			) : (
				<CarouselRing
					eager={eager}
					label={`${moving ? "Photos and videos" : "Photos"} from ${author}`}
					onBroken={(url) => drop(url)()}
					onMeasure={measure}
					onOpen={(index) => handle.open(feedItemId(index))}
					photos={described}
					ratios={ratios}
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
