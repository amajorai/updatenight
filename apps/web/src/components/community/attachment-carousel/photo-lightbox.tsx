"use client";

import {
	Dialog,
	DialogContent,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import type { CarouselPhoto } from "./carousel-geometry";

/**
 * The whole photo, uncropped, over the page. A dialog rather than a new tab:
 * the reader stays in the feed, Escape or the cross brings them back to the
 * same card, and a phone does not open a bare image file in another tab.
 */
export function PhotoLightbox({
	count,
	index,
	onClose,
	open,
	photo,
}: {
	count: number;
	index: number;
	onClose: () => void;
	open: boolean;
	photo: CarouselPhoto;
}) {
	return (
		<Dialog
			onOpenChange={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<DialogContent
				className="grid h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none place-items-center gap-0 rounded-none bg-transparent p-0 shadow-none ring-0 sm:max-w-none dark:ring-0"
				// The content fills the screen so the photo can be as large as it
				// fits; a click on the empty space around it closes, like a backdrop.
				onClick={(event) => {
					if (event.target === event.currentTarget) {
						onClose();
					}
				}}
			>
				<DialogTitle className="sr-only">
					{count > 1
						? `Photo ${index + 1} of ${count}: ${photo.alt}`
						: photo.alt}
				</DialogTitle>
				{/* biome-ignore lint/performance/noImgElement: feed photos are served from the public bucket on its own domain */}
				<img
					alt={photo.alt}
					className="h-auto max-h-[calc(100dvh-2rem)] w-auto max-w-[calc(100vw-2rem)] rounded-2xl object-contain"
					decoding="async"
					height={photo.height}
					src={photo.url}
					width={photo.width}
				/>
			</DialogContent>
		</Dialog>
	);
}
