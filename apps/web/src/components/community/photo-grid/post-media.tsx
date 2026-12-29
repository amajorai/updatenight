"use client";

import { useMemo } from "react";
import { linkedVideos, postMedia } from "@/src/lib/media";
import { AttachmentCarousel } from "../attachment-carousel/attachment-carousel";
import { type GridPhoto, PostPhotoGrid } from "./post-photo-grid";

/**
 * What a post leads with, above its words: its photos, then the YouTube and
 * Vimeo videos its text links to. One photo stands whole in its own shape;
 * two to four share a grid. Nothing at all for a post of words only.
 */
export function PostMedia({
	author,
	body,
	photos = [],
}: {
	/** The author's name, for the description of photos that have none. */
	author: string;
	body: string;
	photos?: GridPhoto[];
}) {
	const grid = photos.length > 1;
	const stack = useMemo(
		() => (grid ? linkedVideos(body) : postMedia(photos, body)),
		[body, grid, photos]
	);
	if (!grid && stack.length === 0) {
		return null;
	}
	return (
		<div className="mt-3 mb-3 flex flex-col gap-3">
			{grid && <PostPhotoGrid author={author} photos={photos} />}
			{stack.length > 0 && (
				<AttachmentCarousel author={author} photos={stack} />
			)}
		</div>
	);
}
