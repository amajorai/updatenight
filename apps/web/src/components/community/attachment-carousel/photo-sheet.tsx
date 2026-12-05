"use client";

import { createPortal } from "react-dom";
import { InterceptedModal } from "@/src/components/intercepted-modal";
import type { CarouselPhoto } from "./carousel-geometry";

/**
 * The whole photo, uncropped, in the same sheet an entry opens in from a
 * list. Opened in place, so closing it leaves the reader on the same post.
 * It goes to the end of the page, so no transform or containment of the
 * feed around the post can hold the fixed sheet inside the post.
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
				{/* biome-ignore lint/performance/noImgElement: feed photos are served from the public bucket on its own domain */}
				<img
					alt={photo.alt}
					className="h-auto max-h-[calc(100svh-10rem)] w-auto max-w-full rounded-xl bg-frame object-contain"
					decoding="async"
					height={photo.height}
					src={photo.url}
					width={photo.width}
				/>
				<figcaption className="max-w-prose text-center text-[14px] text-foreground/60 leading-relaxed">
					{photo.alt}
				</figcaption>
			</figure>
		</InterceptedModal>,
		document.body
	);
}
