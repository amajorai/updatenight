/*
 * The small rules of the media gallery (media-gallery.tsx), kept apart from
 * the component so they can be tested without a DOM.
 */

import { ROOMY_DOTS_MAX } from "@updatenight/ui/lib/step-dots";
import type { CSSProperties } from "react";
import { embedOf, type StackMedia } from "@/src/lib/media";

/** Up to this many pieces the gallery has a dot for each; past it, a count. */
export const DOTS_MAX = ROOMY_DOTS_MAX;

/** The tallest a slide gets, so a phone photo or a short fits the screen. */
export const SLIDE_MAX_HEIGHT = "80svh";

const WIDE = 16 / 9;

/** Whether a piece plays: it stays in front until the reader moves on. */
export function isMovingPiece(piece: StackMedia | undefined): boolean {
	return piece !== undefined && piece.kind !== "image";
}

/**
 * The pieces to show once the files in `failed` turned out not to load. A
 * video that does not load leaves its still; a picture leaves the gallery,
 * and so does an embed of a site we have no player for.
 */
export function shownPieces(
	media: readonly StackMedia[],
	failed: readonly string[]
): StackMedia[] {
	const seen = new Set<string>();
	return media
		.flatMap((piece): StackMedia[] => {
			if (piece.kind === "embed") {
				return embedOf(piece.url) ? [piece] : [];
			}
			if (!failed.includes(piece.url)) {
				return [piece];
			}
			return piece.kind === "video" && piece.poster
				? [{ ...piece, kind: "image", poster: undefined, url: piece.poster }]
				: [];
		})
		.filter((piece) => {
			if (seen.has(piece.url) || failed.includes(piece.url)) {
				return false;
			}
			seen.add(piece.url);
			return true;
		});
}

/** The box of a video: its own shape, and never taller than the screen. */
export function videoBox(size: {
	height: number;
	width: number;
}): CSSProperties {
	const ratio =
		size.width > 0 && size.height > 0 ? size.width / size.height : WIDE;
	return {
		aspectRatio: String(ratio),
		maxWidth: `calc(${SLIDE_MAX_HEIGHT} * ${ratio})`,
	};
}
