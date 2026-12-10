"use client";

import { createPortal } from "react-dom";
import { InterceptedModal } from "@/src/components/intercepted-modal";
import { VideoCn } from "@/src/components/video-player/video-cn";
import { embedName, embedOf, embedPlayerUrl } from "@/src/lib/media";
import type { CarouselPhoto } from "./carousel-geometry";

/** Room the sheet keeps above and below the media, in CSS. */
const ROOM = "10rem";

/**
 * The width a video may take so its height still fits on screen: the full
 * width for a wide video, less for a tall one.
 */
function fitWidth(photo: CarouselPhoto): string {
	const ratio =
		photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 16 / 9;
	return `min(100%, calc((100svh - ${ROOM}) * ${ratio.toFixed(4)}))`;
}

function Media({ photo }: { photo: CarouselPhoto }) {
	if (photo.kind === "video") {
		return (
			<div className="w-full" style={{ maxWidth: fitWidth(photo) }}>
				<VideoCn
					autoPlay
					className="rounded-2xl border-0"
					controls={{ chapters: false, playbackRate: false, quality: false }}
					poster={photo.poster}
					src={photo.url}
				/>
			</div>
		);
	}
	if (photo.kind === "embed") {
		const embed = embedOf(photo.url);
		if (!embed) {
			return null;
		}
		return (
			<div
				className="aspect-video w-full overflow-hidden rounded-2xl bg-black"
				style={{ maxWidth: fitWidth(photo) }}
			>
				<iframe
					allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
					allowFullScreen
					className="size-full border-0"
					referrerPolicy="strict-origin-when-cross-origin"
					src={embedPlayerUrl(embed, true)}
					title={photo.alt || `${embedName(embed)} video`}
				/>
			</div>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: feed photos are served from the public bucket on its own domain
		<img
			alt={photo.alt}
			className="h-auto max-h-[calc(100svh-10rem)] w-auto max-w-full rounded-xl bg-frame object-contain"
			decoding="async"
			height={photo.height || undefined}
			src={photo.url}
			width={photo.width || undefined}
		/>
	);
}

/**
 * The whole photo, uncropped, or the video with sound and controls, in the
 * same sheet an entry opens in from a list. Opened in place, so closing it
 * leaves the reader on the same post. It goes to the end of the page, so no
 * transform or containment of the feed around the post can hold the fixed
 * sheet inside the post.
 */
export function PhotoSheet({
	label,
	onClose,
	photo,
}: {
	/** Names the sheet, such as "Photo 2 of 3". */
	label: string;
	onClose: () => void;
	photo: CarouselPhoto;
}) {
	return createPortal(
		<InterceptedModal label={label} onClose={onClose}>
			<figure className="flex min-h-full flex-col items-center justify-center gap-3 px-4 pt-16 pb-8 sm:px-10">
				<Media photo={photo} />
				{photo.alt && (
					<figcaption className="max-w-prose text-center text-[14px] text-foreground/60 leading-relaxed">
						{photo.alt}
					</figcaption>
				)}
			</figure>
		</InterceptedModal>,
		document.body
	);
}
