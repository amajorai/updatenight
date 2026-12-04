"use client";

/*
 * The photos of a feed post. Adapted from Bencho's Carousel block
 * (https://github.com/cabralorenzo/bencho, blocks/carousel).
 * Copyright (c) 2026 Lorenzo Cabra. MIT License: permission is granted, free
 * of charge, to use, copy, modify, merge, publish and distribute it, provided
 * the copyright notice and the permission notice in LICENSE (in this folder)
 * are kept with all copies or substantial portions.
 *
 * One photo is a single still card in its own shape. Two to four stand on a
 * ring that turns. Either way a click on the photo in front opens it whole.
 */

import type { CSSProperties } from "react";
import { useState } from "react";
import "./attachment-carousel.css";
import { CarouselCard } from "./carousel-card";
import { type CarouselPhoto, photoAlt, singleRatio } from "./carousel-geometry";
import { CarouselRing } from "./carousel-ring";
import { useReducedMotion } from "./carousel-spring";
import { PhotoLightbox } from "./photo-lightbox";

function SinglePhoto({
	onOpen,
	photo,
}: {
	onOpen: () => void;
	photo: CarouselPhoto;
}) {
	const still = useReducedMotion();
	const shape = {
		"--un-car-ratio": singleRatio(photo.width, photo.height),
	} as CSSProperties;
	return (
		<button
			aria-haspopup="dialog"
			className="un-car-single"
			onClick={onOpen}
			style={shape}
			type="button"
		>
			<CarouselCard photo={photo} still={still} />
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
	// The index stays when the lightbox closes, so it can animate out with
	// the photo still in it.
	const [lightbox, setLightbox] = useState({ index: 0, open: false });
	const count = photos.length;
	const described = photos.map((photo, index) => ({
		...photo,
		alt: photoAlt(photo.alt, index, count, author),
	}));
	const first = described[0];
	if (!first) {
		return null;
	}
	const openAt = (index: number) => setLightbox({ index, open: true });

	return (
		<div className="un-car">
			{count === 1 ? (
				<SinglePhoto onOpen={() => openAt(0)} photo={first} />
			) : (
				<CarouselRing
					label={`Photos from ${author}`}
					onOpen={openAt}
					photos={described}
				/>
			)}
			<PhotoLightbox
				count={count}
				index={lightbox.index}
				onClose={() => setLightbox((current) => ({ ...current, open: false }))}
				open={lightbox.open}
				photo={described[lightbox.index] ?? first}
			/>
		</div>
	);
}
