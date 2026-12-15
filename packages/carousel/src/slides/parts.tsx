import type { CSSProperties, ReactNode } from "react";
import { FONT_FAMILY } from "../fonts";
import { LOGO_DATA_URI } from "../logo";
import { sizeOf } from "../picture";
import { longDate } from "../text";
import { GAP, INK, MARGIN, TYPE } from "../theme";
import type { ImageData, SlidePlace } from "../types";

// The pieces every slide is built from. takumi needs an explicit display on
// each box and reads inline styles only, and it draws a plain <img> to a
// static picture. Everything stands on one left edge, and nothing here has a
// border, a gradient or a shadow: size and three tones of grey carry the
// hierarchy.

export const SITE_NAME = "Update Night";
// The app's address: updatenight.com itself is still the old newsletter.
export const SITE_HOST = "app.updatenight.com";

/** One or more lines that end in an ellipsis when the text is too long. */
export function clamp(lines: number): CSSProperties {
	return {
		display: "flex",
		lineClamp: lines,
		overflow: "hidden",
		overflowWrap: "anywhere",
		textOverflow: "ellipsis",
	};
}

/** A title: Geist, medium, set tight, as on the site. */
export const DISPLAY: CSSProperties = {
	fontWeight: 500,
	letterSpacing: "-0.04em",
};

/** The tracking and weight of a title, for fitting it (see `fitHeading`). */
export const DISPLAY_TYPE = { tracking: -0.04, weight: 500 } as const;

/** The line height of the text size, as a multiple of its font size. */
export const TEXT_LEADING = 1.32;

/** The height of the top bar and of the bottom row. */
export const BAR = 40;

const MARK = 32;

/**
 * The mark and name on the left, the slide's number on the right. The first
 * slide is the face of the post, so it also says which day it is.
 */
function TopBar({ place }: { place: SlidePlace }) {
	const size = TYPE[place.format].small;
	const date = place.index === 0 ? longDate(place.date) : "";
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				height: BAR,
				flexShrink: 0,
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
				<img
					alt={SITE_NAME}
					height={MARK}
					src={LOGO_DATA_URI}
					style={{ width: MARK, height: MARK }}
					width={MARK}
				/>
				<span style={{ display: "flex", fontSize: size, fontWeight: 500 }}>
					{SITE_NAME}
				</span>
				{date ? (
					<span
						style={{
							display: "flex",
							marginLeft: 6,
							fontSize: size,
							color: INK.soft,
						}}
					>
						{date}
					</span>
				) : null}
			</div>
			<span
				style={{
					display: "flex",
					fontSize: size,
					fontVariantNumeric: "tabular-nums",
					color: INK.quiet,
				}}
			>
				{place.index + 1}/{place.total}
			</span>
		</div>
	);
}

/**
 * A slide: the black ground, the margin, the top bar, and its content in a
 * column under the bar.
 */
export function Frame({
	children,
	place,
}: {
	children: ReactNode;
	place: SlidePlace;
}) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				width: "100%",
				height: "100%",
				padding: MARGIN,
				background: INK.ground,
				color: INK.text,
				fontFamily: FONT_FAMILY,
				// The fallback font has one weight; do not fake a bold from it.
				fontSynthesis: "none",
			}}
		>
			<TopBar place={place} />
			{children}
		</div>
	);
}

/**
 * The empty space of a slide. It takes whatever height is left over, and
 * stands above the content, so every slide sits on its bottom margin.
 */
export function Space() {
	return <div style={{ display: "flex", flex: 1 }} />;
}

/**
 * The bottom row: one small line on the left. On the first slide of several
 * the right says to swipe.
 */
export function Foot({ left, place }: { left?: string; place: SlidePlace }) {
	const size = TYPE[place.format].small;
	const right = place.index === 0 && place.total > 1 ? "Swipe →" : "";
	return (
		<div
			style={{
				display: "flex",
				alignItems: "flex-end",
				justifyContent: "space-between",
				gap: GAP[place.format].block,
				height: BAR,
				flexShrink: 0,
			}}
		>
			<span
				style={{
					...clamp(1),
					flexShrink: 1,
					fontSize: size,
					fontWeight: 500,
					lineHeight: 1.2,
				}}
			>
				{left ?? ""}
			</span>
			{right ? (
				<span
					style={{
						display: "flex",
						flexShrink: 0,
						fontSize: size,
						fontWeight: 500,
						lineHeight: 1.2,
					}}
				>
					{right}
				</span>
			) : null}
		</div>
	);
}

const PICTURE_RADIUS = 14;

/**
 * Every picture is drawn in greys, so a whole carousel is black and white,
 * as the site's mark is: no cover, logo or news picture brings its colour.
 */
export const MONO: CSSProperties = { filter: "grayscale(1)" };

/**
 * A picture, whole and in its own shape: the caller gives the size it fits
 * in (see `fitPicture`), so nothing is cropped and nothing is put behind
 * it. It is drawn in greys (see `MONO`).
 */
export function Picture({
	height,
	src,
	width,
}: {
	height: number;
	src: ImageData;
	width: number;
}) {
	return (
		<div
			style={{
				display: "flex",
				flexShrink: 0,
				width,
				height,
				borderRadius: PICTURE_RADIUS,
				overflow: "hidden",
			}}
		>
			<img
				alt=""
				height={height}
				src={src}
				style={{ ...MONO, width, height, objectFit: "contain" }}
				width={width}
			/>
		</div>
	);
}

/** The side of a logo's tile. */
export const LOGO_TILE = { portrait: 280, square: 220 } as const;

/**
 * The picture when there is no cover or article picture: the maker's or the
 * outlet's logo, whole, in greys, on a white tile, so a dark mark with a
 * clear background still shows. A small logo, such as a 128 px icon, is
 * blown up less, so it stays sharp.
 */
export function LogoTile({ side, src }: { side: number; src: ImageData }) {
	const own = sizeOf(src);
	const most = Math.round(side * 0.68);
	const least = Math.round(side * 0.45);
	const inner = own
		? Math.max(least, Math.min(most, Math.max(own.width, own.height)))
		: most;
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
				width: side,
				height: side,
				borderRadius: Math.round(side * 0.2),
				overflow: "hidden",
				background: INK.text,
			}}
		>
			<img
				alt=""
				height={inner}
				src={src}
				style={{ ...MONO, width: inner, height: inner, objectFit: "contain" }}
				width={inner}
			/>
		</div>
	);
}

/** Text of the text size, in white or grey, with the space around it. */
export function Text({
	after = 0,
	before = 0,
	children,
	color = INK.soft,
	lines,
	size,
}: {
	/** The space under it. */
	after?: number;
	/** The space above it. */
	before?: number;
	children: ReactNode;
	color?: string;
	lines: number;
	size: number;
}) {
	return (
		<div
			style={{
				...clamp(lines),
				flexShrink: 0,
				marginTop: before,
				marginBottom: after,
				fontSize: size,
				lineHeight: TEXT_LEADING,
				color,
			}}
		>
			{children}
		</div>
	);
}

const POINT_MARK = 8;
const POINT_INDENT = 22;

/** The gap between two points. */
export const POINT_GAP = 12;

/** The indent of a point's text: its mark and the gap after it. */
export const POINT_OFFSET = POINT_MARK + POINT_INDENT;

/** Key points, each after a small square mark. */
export function Points({
	before = 0,
	items,
	size,
}: {
	/** The space above them. */
	before?: number;
	/** Each point with the number of lines it may take. */
	items: { lines: number; text: string }[];
	size: number;
}) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				flexShrink: 0,
				gap: POINT_GAP,
				marginTop: before,
			}}
		>
			{items.map((item) => (
				<div
					key={item.text}
					style={{
						display: "flex",
						alignItems: "flex-start",
						gap: POINT_INDENT,
					}}
				>
					<span
						style={{
							display: "flex",
							flexShrink: 0,
							width: POINT_MARK,
							height: POINT_MARK,
							marginTop: Math.round((size * TEXT_LEADING - POINT_MARK) / 2),
							background: INK.quiet,
						}}
					/>
					<span
						style={{
							...clamp(item.lines),
							flex: 1,
							minWidth: 0,
							fontSize: size,
							lineHeight: TEXT_LEADING,
							color: INK.soft,
						}}
					>
						{item.text}
					</span>
				</div>
			))}
		</div>
	);
}
