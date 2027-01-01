"use client";

/*
 * A video file of the gallery in the site's player (video-player, videoCn).
 * It starts muted while its slide is in front and on screen, and stops when
 * it is not. Its own file, so the player loads only for a page that plays one.
 */

import { useEffect, useRef } from "react";
import { VideoCn } from "@/src/components/video-player/video-cn";
import type { StackMedia } from "@/src/lib/media";

const CONTROLS = {
	chapters: false,
	playbackRate: false,
	quality: false,
} as const;

interface GalleryVideoProps {
	/** In front and on screen. */
	active: boolean;
	/** Starts by itself; off for a reader who asked for less motion. */
	autoPlay: boolean;
	onFail: (url: string) => void;
	onSize: (size: { height: number; width: number }) => void;
	piece: StackMedia;
}

export function GalleryVideo({
	active,
	autoPlay,
	onFail,
	onSize,
	piece,
}: GalleryVideoProps) {
	const video = useRef<HTMLVideoElement | null>(null);
	const muted = useRef(false);

	useEffect(() => {
		const el = video.current;
		if (!el) {
			return;
		}
		const measure = () => {
			if (el.videoWidth > 0 && el.videoHeight > 0) {
				onSize({ height: el.videoHeight, width: el.videoWidth });
			}
		};
		const fail = () => {
			if (el.error) {
				onFail(piece.url);
			}
		};
		measure();
		el.addEventListener("loadedmetadata", measure);
		el.addEventListener("error", fail);
		return () => {
			el.removeEventListener("loadedmetadata", measure);
			el.removeEventListener("error", fail);
		};
	}, [onFail, onSize, piece.url]);

	useEffect(() => {
		const el = video.current;
		if (!el) {
			return;
		}
		if (!active) {
			el.pause();
			return;
		}
		if (!autoPlay) {
			return;
		}
		if (!muted.current) {
			// Once only: a reader who turned the sound on keeps it on.
			muted.current = true;
			el.muted = true;
		}
		// A browser that refuses (data saver, low power) keeps the still.
		const start = () => {
			el.play().catch(() => undefined);
		};
		// The player sets the file after this effect, so the first start waits.
		if (el.readyState >= el.HAVE_METADATA) {
			start();
			return;
		}
		el.addEventListener("loadedmetadata", start, { once: true });
		return () => el.removeEventListener("loadedmetadata", start);
	}, [active, autoPlay]);

	return (
		<VideoCn
			// It fills its box, as the still under it does.
			className="size-full rounded-none border-0 [&_video:not([data-fullscreen])]:object-cover [&_video]:h-full"
			controls={CONTROLS}
			defaultMuted
			loop
			poster={piece.poster}
			ref={video}
			src={piece.url}
		/>
	);
}
