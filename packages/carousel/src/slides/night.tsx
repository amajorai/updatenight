import type { CSSProperties, ReactNode } from "react";
import { type Box, citySvg, clockSvg, starsSvg, svgUri } from "../art";
import { FONT_FAMILY } from "../fonts";
import { type Accent, INK, oklch, PAD, SIZES, WIDTH } from "../theme";
import type { SlidePlace } from "../types";
import { TOP_BAR } from "./parts";

// The night sky every slide sits on, with its stars, city and clock.

const CLOCK = svgUri(clockSvg(480));

/** The height of the city drawing on a slide of each format. */
export const CITY_HEIGHT = { portrait: 250, square: 200 } as const;

/**
 * The night sky every slide sits on. The glow on the horizon takes the two
 * accent colours of the slide. `city` adds the skyline along the bottom.
 * Stars keep to the margins, the top bar aside, unless `quiet` names the
 * boxes that hold text: then they fill the rest of the sky.
 */
export function Night({
	accent,
	children,
	city = false,
	place,
	quiet,
}: {
	accent: Accent;
	children: ReactNode;
	city?: boolean;
	place: SlidePlace;
	quiet?: Box[];
}) {
	const { height } = SIZES[place.format];
	const pad = PAD[place.format];
	const fill: CSSProperties = {
		position: "absolute",
		top: 0,
		left: 0,
		width: WIDTH,
		height,
		display: "flex",
	};
	const cityHeight = CITY_HEIGHT[place.format];
	const glow = city ? 0.62 : 0.42;
	const bar: Box = [0, pad - 14, WIDTH, pad + TOP_BAR[place.format] + 14];
	const skip: Box[] = quiet
		? [bar, ...quiet]
		: [[pad - 18, pad - 14, WIDTH - pad + 18, height]];
	const fade = (stop: { c: number; h: number; l: number }) =>
		`${oklch(stop.l, stop.c, stop.h, glow)} 0%, ${oklch(stop.l, stop.c, stop.h, 0)} 72%`;
	return (
		<div
			style={{
				position: "relative",
				width: "100%",
				height: "100%",
				display: "flex",
				background: INK.skyTop,
				color: INK.text,
				fontFamily: FONT_FAMILY,
				// The fallback font has one weight; do not fake a bold from it.
				fontSynthesis: "none",
			}}
		>
			<div
				style={{
					...fill,
					backgroundImage: `linear-gradient(180deg, ${INK.skyTop} 0%, ${INK.skyMid} 44%, ${INK.skyWarm} 78%, ${INK.skyLow} 100%)`,
				}}
			/>
			<div
				style={{
					...fill,
					backgroundImage: `radial-gradient(70% 45% at 82% 10%, ${oklch(0.42, 0.1, 280, 0.5)}, ${oklch(0.42, 0.1, 280, 0)} 70%)`,
				}}
			/>
			<img
				alt=""
				height={height}
				src={svgUri(starsSvg(place.index + 11, WIDTH, height, skip))}
				style={fill}
				width={WIDTH}
			/>
			<div
				style={{
					...fill,
					backgroundImage: `radial-gradient(80% 32% at 28% 100%, ${fade(accent.from)})`,
				}}
			/>
			<div
				style={{
					...fill,
					backgroundImage: `radial-gradient(80% 32% at 74% 100%, ${fade(accent.to)})`,
				}}
			/>
			{city ? (
				<img
					alt=""
					height={cityHeight}
					src={svgUri(citySvg(place.index + 3, WIDTH, cityHeight, 0.35))}
					style={{
						position: "absolute",
						left: 0,
						bottom: 0,
						width: WIDTH,
						height: cityHeight,
					}}
					width={WIDTH}
				/>
			) : null}
			{city ? (
				<div
					style={{
						position: "absolute",
						left: 0,
						bottom: 0,
						width: WIDTH,
						height: Math.round(cityHeight * 0.7),
						display: "flex",
						backgroundImage:
							"linear-gradient(0deg, rgba(3,5,17,0.92) 0%, rgba(3,5,17,0.7) 45%, rgba(3,5,17,0) 100%)",
					}}
				/>
			) : null}
			<div style={{ ...fill, flexDirection: "column", padding: pad }}>
				{children}
			</div>
		</div>
	);
}

/** The midnight clock with its glow, placed from the top right corner. */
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
					backgroundImage: `radial-gradient(50% 50% at 50% 50%, ${oklch(0.9, 0.06, 85, 0.3)} 0%, ${oklch(0.7, 0.12, 300, 0.14)} 45%, ${oklch(0.7, 0.12, 300, 0)} 70%)`,
				}}
			/>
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
