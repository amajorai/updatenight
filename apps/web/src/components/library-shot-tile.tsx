"use client";

import { useFailedPictures } from "@/src/components/use-failed-pictures";
import type { LibraryPreviewShot } from "@/src/lib/catalog-entry";

/** One photo of a component on its own colour; its name when the file is gone. */
export function ShotTile({
	className,
	shot,
}: {
	className?: string;
	shot: LibraryPreviewShot;
}) {
	const { usable, watch } = useFailedPictures();
	const src = usable(shot.url);
	if (!src) {
		return (
			<div
				className={`flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-frame p-1.5 text-center font-display text-frame-ink/75 text-lg leading-none ${className ?? ""}`}
			>
				{shot.name}
			</div>
		);
	}
	return (
		<div
			className={`flex min-h-0 min-w-0 items-center justify-center overflow-hidden p-1.5 ${className ?? ""}`}
			style={{ backgroundColor: shot.background }}
		>
			{/* biome-ignore lint/performance/noImgElement: captured previews are served from the asset bucket */}
			{/* biome-ignore lint/correctness/useImageSize: sized by the tile */}
			<img
				alt={`${shot.name} component preview`}
				className="max-h-full max-w-full object-contain"
				loading="lazy"
				{...watch(src)}
			/>
		</div>
	);
}
