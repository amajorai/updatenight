"use client";

/*
 * One photo card and its press tilt. Adapted from Bencho's Carousel block
 * (MIT, Lorenzo Cabra, https://github.com/cabralorenzo/bencho, see LICENSE in
 * this folder).
 */

import type { PointerEvent } from "react";
import { useRef, useState } from "react";
import type { CarouselPhoto } from "./carousel-geometry";
import { clamp, useSpring } from "./carousel-spring";

/** How far the card tilts at the edge under the pointer, in degrees. */
const MAX_TILT = 6.5;
/** How far the card sinks away under the pointer, in pixels. */
const SINK_PX = 5;
/** Strength of the dent under the pointer and of the rim opposite it. */
const DENT = 0.25;
const RIM = 0.08;

/**
 * The card sinks where it is pressed: the point under the pointer goes away
 * and the far side comes up, so it reads as touched rather than displayed.
 * The spring is on the pointer position, so the tilt and both gradients are
 * readings of one number.
 */
export function CarouselCard({
	off = false,
	photo,
	still,
}: {
	/** True while a finger turns the ring: the card is carried, not pressed. */
	off?: boolean;
	photo: CarouselPhoto;
	/** Less motion asked for: no tilt at all. */
	still: boolean;
}) {
	const skin = useRef<HTMLDivElement | null>(null);
	const [point, setPoint] = useState({ x: 0, y: 0 });
	const [pressed, setPressed] = useState(false);

	const live = pressed && !off && !still;
	const sx = useSpring(live ? point.x : 0, still);
	const sy = useSpring(live ? point.y : 0, still);
	const lit = useSpring(live ? 1 : 0, still);

	const px = ((sx + 1) / 2) * 100;
	const py = ((sy + 1) / 2) * 100;

	function track(event: PointerEvent<HTMLDivElement>) {
		const el = skin.current;
		if (!el || still) {
			return;
		}
		const box = el.getBoundingClientRect();
		setPoint({
			x: clamp(((event.clientX - box.left) / box.width) * 2 - 1, -1, 1),
			y: clamp(((event.clientY - box.top) / box.height) * 2 - 1, -1, 1),
		});
		setPressed(true);
	}

	function leave(event: PointerEvent<HTMLDivElement>) {
		const el = skin.current;
		const to = event.relatedTarget as Node | null;
		if (!(el && to && el.contains(to))) {
			setPressed(false);
		}
	}

	return (
		<div
			className="un-car-card"
			onPointerCancel={() => setPressed(false)}
			onPointerMove={track}
			onPointerOut={leave}
			ref={skin}
			style={{
				transform: `translateZ(${(-SINK_PX * lit).toFixed(2)}px) rotateX(${(-sy * MAX_TILT).toFixed(2)}deg) rotateY(${(sx * MAX_TILT).toFixed(2)}deg)`,
			}}
		>
			{/* biome-ignore lint/performance/noImgElement: feed photos are served from the public bucket on its own domain */}
			<img
				alt={photo.alt}
				className="un-car-photo"
				decoding="async"
				draggable={false}
				height={photo.height}
				loading="lazy"
				src={photo.url}
				width={photo.width}
			/>
			<span
				aria-hidden="true"
				className="un-car-sheen"
				style={{
					backgroundImage: `radial-gradient(44% 36% at ${px.toFixed(1)}% ${py.toFixed(1)}%, rgb(9 14 28 / ${(DENT * lit).toFixed(3)}) 0%, rgb(9 14 28 / 0) 100%), radial-gradient(54% 44% at ${(100 - px).toFixed(1)}% ${(100 - py).toFixed(1)}%, rgb(255 255 255 / ${(RIM * lit).toFixed(3)}) 0%, rgb(255 255 255 / 0) 100%)`,
				}}
			/>
		</div>
	);
}
