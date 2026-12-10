"use client";

/*
 * One photo and its lean under the pointer. Adapted from Bencho's Carousel
 * block (MIT, Lorenzo Cabra, https://github.com/cabralorenzo/bencho, see
 * LICENSE in this folder).
 */

import type { PointerEvent } from "react";
import { useRef, useState } from "react";
import type { CarouselPhoto } from "./carousel-geometry";
import { isMoving } from "./carousel-geometry";
import { clamp, useSpring } from "./carousel-motion";
import { MovingPicture } from "./moving-picture";

/**
 * How far the photo leans at its edge under the pointer, in degrees. Kept
 * small: the photo fills the column, so a deep lean would push its near edge
 * past the frame.
 */
const MAX_TILT = 4;
/** How far the photo sinks away under the pointer, in pixels. */
const SINK_PX = 4;
/** How dark the dent under the pointer gets. */
const DENT = 0.22;

/**
 * The photo sinks where the pointer is: that point goes away and the far side
 * comes up, so it reads as touched rather than displayed. The spring is on
 * the pointer position, so the lean and the dent are readings of one number.
 */
export function CarouselCard({
	asleep,
	eager = false,
	imageRef,
	off = false,
	onBroken,
	photo,
	playing = false,
	still,
}: {
	/** Off screen: springs settle at once and run no frame loop. */
	asleep: boolean;
	/** Load the picture at once: the first one of the first story on screen. */
	eager?: boolean;
	/** Lets the viewer grow out of this picture when it opens. */
	imageRef?: (node: HTMLImageElement | null) => void;
	/** The picture failed to load, so the stack can leave it out. */
	onBroken?: () => void;
	/** True while a finger turns the carousel: carried, not pressed. */
	off?: boolean;
	photo: CarouselPhoto;
	/** A video or an embed plays, muted and looped: on screen and in front. */
	playing?: boolean;
	/** Less motion asked for: no lean and no spring. */
	still: boolean;
}) {
	const skin = useRef<HTMLDivElement | null>(null);
	const [point, setPoint] = useState({ x: 0, y: 0 });
	const [pressed, setPressed] = useState(false);

	const instant = still || asleep;
	const live = pressed && !off && !instant;
	const sx = useSpring(live ? point.x : 0, instant);
	const sy = useSpring(live ? point.y : 0, instant);
	const lit = useSpring(live ? 1 : 0, instant);

	function track(event: PointerEvent<HTMLDivElement>) {
		const el = skin.current;
		if (!el || instant) {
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

	const px = (((sx + 1) / 2) * 100).toFixed(1);
	const py = (((sy + 1) / 2) * 100).toFixed(1);
	// At rest the photo carries no transform at all, so a long feed of them
	// holds no 3D layers.
	const resting = lit === 0 && sx === 0 && sy === 0;

	return (
		<div
			className="un-car-card"
			onPointerCancel={() => setPressed(false)}
			onPointerMove={track}
			onPointerOut={leave}
			ref={skin}
			style={
				resting
					? undefined
					: {
							transform: `translateZ(${(-SINK_PX * lit).toFixed(2)}px) rotateX(${(-sy * MAX_TILT).toFixed(2)}deg) rotateY(${(sx * MAX_TILT).toFixed(2)}deg)`,
						}
			}
		>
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
			{!resting && (
				<span
					aria-hidden="true"
					className="un-car-dent"
					style={{
						backgroundImage: `radial-gradient(44% 36% at ${px}% ${py}%, rgb(0 0 0 / ${(DENT * lit).toFixed(3)}) 0%, rgb(0 0 0 / 0) 100%)`,
					}}
				/>
			)}
		</div>
	);
}
