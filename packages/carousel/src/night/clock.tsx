import { clockSvg, svgUri } from "./art";
import { HALO } from "./halo-picture";

// Pieces shared by the share images of the site (apps/web/app/og) and the
// banners of the newsletter.

const CLOCK = svgUri(clockSvg(240));
/** The width of the light around the clock, in clocks. */
const HALO_SIZE = 3;

/**
 * A text that is cut with three dots when it is too long. A block, not a flex
 * box: an emoji is drawn as a picture, and a flex box puts the text next to
 * that picture in a column of its own, where it is cut without the dots.
 */
export const CLAMP = {
	display: "block",
	textOverflow: "ellipsis",
	overflow: "hidden",
} as const;

export function Clock({
	right,
	size,
	top,
}: {
	right: number;
	size: number;
	top: number;
}) {
	return (
		<div
			style={{
				position: "absolute",
				top,
				right,
				width: size,
				height: size,
				display: "flex",
			}}
		>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={size * HALO_SIZE}
				src={HALO}
				style={{
					position: "absolute",
					top: (size * (1 - HALO_SIZE)) / 2,
					left: (size * (1 - HALO_SIZE)) / 2,
					width: size * HALO_SIZE,
					height: size * HALO_SIZE,
				}}
				width={size * HALO_SIZE}
			/>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={size}
				src={CLOCK}
				style={{ width: size, height: size }}
				width={size}
			/>
		</div>
	);
}
