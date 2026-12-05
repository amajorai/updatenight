"use client";

/*
 * The photos of a feed post. Adapted from Bencho's Carousel block
 * (https://github.com/cabralorenzo/bencho, blocks/carousel).
 * Copyright (c) 2026 Lorenzo Cabra. MIT License: permission is granted, free
 * of charge, to use, copy, modify, merge, publish and distribute it, provided
 * the copyright notice and the permission notice in LICENSE (in this folder)
 * are kept with all copies or substantial portions.
 *
 * One photo stands on its own, the full width of the post column. Two to four
 * stand on a turntable. Either way the frame takes its shape from the first
 * photo before it loads, and a click on the photo in front opens it whole in
 * the entry sheet.
 */

import type { CSSProperties } from "react";
import { useRef, useState } from "react";
import "./attachment-carousel.css";
import { CarouselCard } from "./carousel-card";
import { type CarouselPhoto, frameRatio, photoAlt } from "./carousel-geometry";
import { useInView, useReducedMotion } from "./carousel-motion";
import { CarouselRing } from "./carousel-ring";
import { PhotoSheet } from "./photo-sheet";

function SinglePhoto({
	onOpen,
	photo,
}: {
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
			<CarouselCard asleep={!inView} photo={photo} still={still} />
		</button>
	);
}

export function AttachmentCarousel({
	author,
	photos,
}: {
	/** The author's name, for the description of photos that have none. */
	author: string;
	photos: CarouselPhoto[];
}) {
	const [open, setOpen] = useState<number | null>(null);
	const count = photos.length;
	const described = photos.map((photo, index) => ({
		...photo,
		alt: photoAlt(photo.alt, index, count, author),
	}));
	const first = described[0];
	if (!first) {
		return null;
	}
	const shown = open === null ? undefined : described[open];
	const frame = {
		"--un-car-ratio": frameRatio(first.width, first.height),
	} as CSSProperties;

	return (
		<div className="un-car" style={frame}>
			{count === 1 ? (
				<SinglePhoto onOpen={() => setOpen(0)} photo={first} />
			) : (
				<CarouselRing
					label={`Photos from ${author}`}
					onOpen={setOpen}
					photos={described}
				/>
			)}
			{shown && open !== null && (
				<PhotoSheet
					label={count > 1 ? `Photo ${open + 1} of ${count}` : shown.alt}
					onClose={() => setOpen(null)}
					photo={shown}
				/>
			)}
		</div>
	);
}
