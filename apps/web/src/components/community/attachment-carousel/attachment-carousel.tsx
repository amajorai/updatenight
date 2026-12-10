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
 * whole in the entry sheet. A video plays muted while it is on screen and in
 * front, and with sound once opened.
 */

import type { CSSProperties } from "react";
import { useRef, useState } from "react";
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
import { PhotoSheet } from "./photo-sheet";

function SinglePhoto({
	eager,
	onBroken,
	onOpen,
	photo,
}: {
	eager: boolean;
	onBroken: () => void;
	onOpen: () => void;
	photo: CarouselPhoto;
}) {
	const still = useReducedMotion();
	const button = useRef<HTMLButtonElement | null>(null);
	const inView = useInView(button);
	return (
		<button
			aria-haspopup="dialog"
			className="un-car-single"
			onClick={onOpen}
			ref={button}
			type="button"
		>
			<CarouselCard
				asleep={!inView}
				eager={eager}
				onBroken={onBroken}
				photo={photo}
				playing={inView && !still}
				still={still}
			/>
		</button>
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
	const [open, setOpen] = useState<number | null>(null);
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
	const shown = open === null ? undefined : described[open];
	const moving = described.some(isMoving);
	const noun = (one: CarouselPhoto) => (isMoving(one) ? "Video" : "Photo");
	const frame = {
		"--un-car-ratio": frameRatio(first.width, first.height),
	} as CSSProperties;

	return (
		<div className="un-car" style={frame}>
			{count === 1 ? (
				<SinglePhoto
					eager={eager}
					onBroken={drop(first.url)}
					onOpen={() => setOpen(0)}
					photo={first}
				/>
			) : (
				<CarouselRing
					eager={eager}
					label={`${moving ? "Photos and videos" : "Photos"} from ${author}`}
					onBroken={(url) => drop(url)()}
					onOpen={setOpen}
					photos={described}
				/>
			)}
			{shown && open !== null && (
				<PhotoSheet
					label={
						count > 1 ? `${noun(shown)} ${open + 1} of ${count}` : shown.alt
					}
					onClose={() => setOpen(null)}
					photo={shown}
				/>
			)}
		</div>
	);
}
