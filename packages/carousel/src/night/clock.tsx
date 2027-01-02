import { clockSvg, svgUri } from "./art";
import { oklch } from "./theme";

// Pieces shared by the share images of the site (apps/web/app/og) and the
// banners of the newsletter.

const CLOCK = svgUri(clockSvg(240));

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
			<div
				style={{
					position: "absolute",
					top: -size * 0.6,
					left: -size * 0.6,
					width: size * 2.2,
					height: size * 2.2,
					display: "flex",
					backgroundImage: `radial-gradient(50% 50% at 50% 50%, ${oklch(0.9, 0.06, 85, 0.3)} 0%, ${oklch(0.7, 0.12, 300, 0.14)} 45%, rgba(0,0,0,0) 70%)`,
				}}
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
