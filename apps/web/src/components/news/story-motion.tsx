"use client";

import { useRef } from "react";
import "@/src/components/community/attachment-carousel/attachment-carousel.css";
import type { CarouselPhoto } from "@/src/components/community/attachment-carousel/carousel-geometry";
import {
	useInView,
	useReducedMotion,
} from "@/src/components/community/attachment-carousel/carousel-motion";
import { MovingPicture } from "@/src/components/community/attachment-carousel/moving-picture";

/**
 * A story's video in the place of its picture on the news page: the still,
 * and the video playing muted over it while the card is on screen. With
 * less motion asked for it stays the still. The card's link sits over it,
 * so a click opens the story. A top story behind another one is on screen
 * too, so it says with `shown` when it is the one people see.
 */
export function StoryMotion({
	photo,
	shown = true,
}: {
	photo: CarouselPhoto;
	shown?: boolean;
}) {
	const box = useRef<HTMLDivElement | null>(null);
	const inView = useInView(box);
	const still = useReducedMotion();
	return (
		<div className="relative size-full bg-frame" ref={box}>
			<MovingPicture photo={photo} playing={shown && inView && !still} />
		</div>
	);
}
