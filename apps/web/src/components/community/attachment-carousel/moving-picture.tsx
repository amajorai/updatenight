"use client";

/*
 * A video in the media stack: its still, and over it the video itself,
 * muted and looped, while the card is on screen and in front. A video file
 * plays in a plain video element; a YouTube or Vimeo video in the
 * provider's own player, without its controls. The pointer passes through
 * either, so the stack still turns under a drag and opens on a tap, where
 * the video plays with sound (media-sheet.tsx).
 */

import { Play, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { embedName, embedOf, embedPlayerUrl } from "@/src/lib/media";
import type { CarouselPhoto } from "./carousel-geometry";

/**
 * How long a card waits in front and on screen before its video starts, in
 * milliseconds: a feed scrolled past at speed starts no players.
 */
const START_AFTER_MS = 450;

/** True once `on` has held for `ms`; false at once when it drops. */
function useHeld(on: boolean, ms: number): boolean {
	const [held, setHeld] = useState(false);
	useEffect(() => {
		if (!on) {
			setHeld(false);
			return;
		}
		const timer = setTimeout(() => setHeld(true), ms);
		return () => clearTimeout(timer);
	}, [on, ms]);
	return held;
}

function VideoFile({
	photo,
	playing,
}: {
	photo: CarouselPhoto;
	playing: boolean;
}) {
	const video = useRef<HTMLVideoElement | null>(null);
	const [started, setStarted] = useState(false);
	useEffect(() => {
		const el = video.current;
		if (!el) {
			return;
		}
		if (playing) {
			setStarted(true);
			// A browser that refuses (data saver, low power) keeps the still.
			el.play().catch(() => undefined);
		} else {
			el.pause();
		}
	}, [playing]);
	return (
		<video
			aria-label={photo.alt}
			className="un-car-photo"
			disablePictureInPicture
			loop
			muted
			playsInline
			poster={photo.poster}
			preload={started ? "auto" : "none"}
			ref={video}
			src={photo.url}
		/>
	);
}

function EmbeddedPlayer({
	photo,
	playing,
}: {
	photo: CarouselPhoto;
	playing: boolean;
}) {
	const embed = embedOf(photo.url);
	const [ready, setReady] = useState(false);
	useEffect(() => {
		if (!playing) {
			setReady(false);
		}
	}, [playing]);
	return (
		<>
			{photo.poster && (
				// biome-ignore lint/performance/noImgElement lint/correctness/useImageSize: a still from the video provider's own image host, sized by the card
				<img
					alt=""
					className="un-car-photo"
					decoding="async"
					draggable={false}
					loading="lazy"
					src={photo.poster}
				/>
			)}
			{embed && playing && (
				// biome-ignore lint/a11y/noNoninteractiveElementInteractions: onLoad only shows the player once it has loaded
				<iframe
					allow="autoplay; encrypted-media; picture-in-picture"
					className="un-car-embed"
					data-ready={ready}
					onLoad={() => setReady(true)}
					referrerPolicy="strict-origin-when-cross-origin"
					src={embedPlayerUrl(embed, false)}
					tabIndex={-1}
					title={photo.alt || `${embedName(embed)} video`}
				/>
			)}
		</>
	);
}

/** The video of a card, and the small label that says it is one. */
export function MovingPicture({
	photo,
	playing,
}: {
	photo: CarouselPhoto;
	playing: boolean;
}) {
	const live = useHeld(playing, START_AFTER_MS);
	const embed = photo.kind === "embed" ? embedOf(photo.url) : undefined;
	return (
		<>
			{photo.kind === "embed" ? (
				<EmbeddedPlayer photo={photo} playing={live} />
			) : (
				<VideoFile photo={photo} playing={live} />
			)}
			<span aria-hidden="true" className="un-car-badge" data-live={live}>
				{live ? (
					<VolumeX className="size-3.5" strokeWidth={2.2} />
				) : (
					<Play className="size-3 fill-current" strokeWidth={2.2} />
				)}
				{embed ? embedName(embed) : "Video"}
			</span>
		</>
	);
}
