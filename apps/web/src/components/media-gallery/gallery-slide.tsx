"use client";

import { CAROUSEL_SLIDE_SIZE } from "@updatenight/ui/components/image-carousel";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import {
	type ViewerHandle,
	ViewerTrigger,
} from "@/src/components/media-lightbox/media-lightbox";
import { useFailedPictures } from "@/src/components/use-failed-pictures";
import {
	embedName,
	embedOf,
	embedPageUrl,
	embedViewerUrl,
	type StackMedia,
} from "@/src/lib/media";
import { videoBox } from "./gallery-pieces";

/** Item pages show the gallery at most 896 px wide. */
const GALLERY_SIZES = "(max-width: 896px) 100vw, 896px";
/** A YouTube or Vimeo player is wide, whatever shape its still has. */
const PLAYER_SIZE = { height: 0, width: 0 };

const GalleryVideo = dynamic(
	() => import("./gallery-video").then((module) => module.GalleryVideo),
	{ ssr: false }
);

export interface GallerySlideProps {
	/** In front and on screen. */
	active: boolean;
	/** Videos start by themselves; off for a reader who asked for less motion. */
	autoPlay: boolean;
	/** Its picture loads now, not when it comes near. */
	eager: boolean;
	handle: ViewerHandle;
	itemId: string;
	/** Told when the file of a piece does not load. */
	onFail: (url: string) => void;
	/** Told the shape of a picture, for the viewer. */
	onSize: (url: string, size: { height: number; width: number }) => void;
	piece: StackMedia;
}

/**
 * A picture through the optimizer, or as it is when the optimizer refuses it.
 * A click opens it in the viewer, which grows out of it.
 */
function PictureSlide({
	eager,
	handle,
	itemId,
	onFail,
	onSize,
	piece,
}: GallerySlideProps) {
	const [unoptimized, setUnoptimized] = useState(false);
	const known = piece.width > 0 && piece.height > 0;
	return (
		<ViewerTrigger handle={handle} itemId={itemId}>
			{({ imageRef }) => (
				<Image
					alt={piece.alt}
					className="h-auto max-h-[80svh] w-full object-contain"
					height={known ? piece.height : CAROUSEL_SLIDE_SIZE.height}
					loading={eager ? "eager" : "lazy"}
					onError={() => {
						if (unoptimized) {
							onFail(piece.url);
						} else {
							setUnoptimized(true);
						}
					}}
					onLoad={(event) => {
						const { naturalHeight, naturalWidth } = event.currentTarget;
						if (!known && naturalHeight > 0 && naturalWidth > 0) {
							onSize(piece.url, {
								height: naturalHeight,
								width: naturalWidth,
							});
						}
					}}
					ref={imageRef}
					sizes={GALLERY_SIZES}
					src={piece.url}
					unoptimized={unoptimized}
					width={known ? piece.width : CAROUSEL_SLIDE_SIZE.width}
				/>
			)}
		</ViewerTrigger>
	);
}

/** The still of a video, over its whole box. */
function Still({ eager, piece }: { eager: boolean; piece: StackMedia }) {
	const { usable, watch } = useFailedPictures();
	const poster = usable(piece.poster);
	return poster ? (
		// biome-ignore lint/performance/noImgElement lint/correctness/useImageSize: a small still, some from the video provider's own image host, sized by its box
		<img
			alt={piece.alt}
			className="absolute inset-0 size-full object-cover"
			decoding="async"
			loading={eager ? "eager" : "lazy"}
			{...watch(poster)}
		/>
	) : null;
}

/** A video file: its still, and the player once its slide has been in front. */
function VideoSlide({
	active,
	autoPlay,
	eager,
	onFail,
	piece,
}: GallerySlideProps) {
	const [reached, setReached] = useState(false);
	const [size, setSize] = useState({
		height: piece.height,
		width: piece.width,
	});
	useEffect(() => {
		if (active) {
			setReached(true);
		}
	}, [active]);
	const learn = useCallback(
		(next: { height: number; width: number }) => setSize(next),
		[]
	);
	return (
		<div className="relative mx-auto bg-black" style={videoBox(size)}>
			<Still eager={eager} piece={piece} />
			{reached && (
				// Over the box, never in it: the still a video waits with can have
				// another shape, and would stretch the box until the video is there.
				<div className="absolute inset-0">
					<GalleryVideo
						active={active}
						autoPlay={autoPlay}
						onFail={onFail}
						onSize={learn}
						piece={piece}
					/>
				</div>
			)}
		</div>
	);
}

/** A YouTube or Vimeo video in the provider's player, while it is in front. */
function EmbedSlide({ active, autoPlay, eager, piece }: GallerySlideProps) {
	const embed = embedOf(piece.url);
	return (
		<div className="relative mx-auto bg-black" style={videoBox(PLAYER_SIZE)}>
			<Still eager={eager} piece={piece} />
			{embed && active && (
				<iframe
					allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
					allowFullScreen
					className="absolute inset-0 size-full border-0"
					referrerPolicy="strict-origin-when-cross-origin"
					src={autoPlay ? embedPageUrl(embed) : embedViewerUrl(embed)}
					title={piece.alt || `${embedName(embed)} video`}
				/>
			)}
		</div>
	);
}

/** One piece of the gallery, whatever it is. */
export function GallerySlide(props: GallerySlideProps) {
	if (props.piece.kind === "embed") {
		return <EmbedSlide {...props} />;
	}
	return props.piece.kind === "video" ? (
		<VideoSlide {...props} />
	) : (
		<PictureSlide {...props} />
	);
}
