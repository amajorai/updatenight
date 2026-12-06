import type { CSSProperties, ReactNode } from "react";
import { LOGO_DATA_URI } from "../logo";
import { type Accent, INK, oklch } from "../theme";
import type { ImageData, SlidePlace } from "../types";

// The pieces every slide is built from. takumi needs an explicit display on
// each box and reads inline styles only, and it draws a plain <img> to a
// static picture. Nothing here uses a border: fills and colour carry the
// hierarchy.

export const SITE_NAME = "Update Night";
export const SITE_HOST = "updatenight.com";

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

/** The site's hero type: Geist, medium, set tight. */
export const DISPLAY: CSSProperties = {
	fontWeight: 500,
	letterSpacing: "-0.04em",
};

/** Only a picture loaded by `loadImage` is drawn; any other string is not. */
export function isImageData(src: string | undefined): src is ImageData {
	return typeof src === "string" && src.startsWith("data:image/");
}

/** The height of the top bar on each format. */
export const TOP_BAR = { portrait: 48, square: 44 } as const;

/** The mark and name on the left, the slide's number on the right. */
export function TopBar({ place }: { place: SlidePlace }) {
	const height = TOP_BAR[place.format];
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				height,
				flexShrink: 0,
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: 14 }}>
				<img
					alt={SITE_NAME}
					height={40}
					src={LOGO_DATA_URI}
					style={{ width: 40, height: 40 }}
					width={40}
				/>
				<span
					style={{
						display: "flex",
						fontSize: 30,
						fontWeight: 600,
						letterSpacing: "-0.02em",
					}}
				>
					{SITE_NAME}
				</span>
			</div>
			<span
				style={{
					display: "flex",
					alignItems: "center",
					height,
					padding: "0 20px",
					borderRadius: 9999,
					background: INK.lift,
					fontSize: 26,
					fontWeight: 500,
					fontVariantNumeric: "tabular-nums",
					color: INK.textSoft,
				}}
			>
				{place.index + 1} / {place.total}
			</span>
		</div>
	);
}

/** The height of the bottom row on each format. */
export const FOOT = { portrait: 64, square: 64 } as const;

/** What the slide links to on the left, the site's address on the right. */
export function Foot({
	children,
	place,
	right,
}: {
	children?: ReactNode;
	place: SlidePlace;
	/** Replaces the site's address. */
	right?: ReactNode;
}) {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				gap: 24,
				height: FOOT[place.format],
				flexShrink: 0,
			}}
		>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: 16,
					flexShrink: 1,
					minWidth: 0,
				}}
			>
				{children}
			</div>
			{right ?? (
				<span
					style={{
						display: "flex",
						flexShrink: 0,
						fontSize: 26,
						fontWeight: 500,
						color: INK.textQuiet,
					}}
				>
					{SITE_HOST}
				</span>
			)}
		</div>
	);
}

/** A small uppercase line above a title. */
export function Eyebrow({
	children,
	color,
	size = 24,
}: {
	children: ReactNode;
	color?: string;
	size?: number;
}) {
	return (
		<span
			style={{
				...clamp(1),
				flexShrink: 1,
				fontSize: size,
				fontWeight: 600,
				letterSpacing: "0.12em",
				lineHeight: 1.25,
				textTransform: "uppercase",
				color: color ?? INK.textQuiet,
			}}
		>
			{children}
		</span>
	);
}

/** A short fact on a fill, such as "3.4k stars". */
export function Chip({
	children,
	size = 26,
}: {
	children: ReactNode;
	size?: number;
}) {
	return (
		<span
			style={{
				display: "flex",
				alignItems: "center",
				flexShrink: 0,
				padding: `${Math.round(size * 0.36)}px ${Math.round(size * 0.74)}px`,
				borderRadius: 9999,
				background: INK.lift,
				fontSize: size,
				fontWeight: 500,
				color: INK.textSoft,
			}}
		>
			{children}
		</span>
	);
}

/** Words painted with the slide's two accent colours. */
export function AccentText({
	accent,
	children,
	style,
}: {
	accent: Accent;
	children: ReactNode;
	style?: CSSProperties;
}) {
	return (
		<span
			style={{
				display: "flex",
				backgroundImage: accent.text,
				backgroundClip: "text",
				color: "transparent",
				...style,
			}}
		>
			{children}
		</span>
	);
}

/**
 * The square tile of a maker or an entry: its logo on paper, or its first
 * letter on its own hue. The same look as the directory monograms.
 */
export function Tile({
	hue,
	logo,
	name,
	size,
	tilt = 0,
}: {
	hue: number;
	logo?: ImageData;
	name: string;
	size: number;
	tilt?: number;
}) {
	const inner = Math.round(size * 0.7);
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
				width: size,
				height: size,
				borderRadius: Math.round(size * 0.24),
				background: isImageData(logo) ? INK.paper : oklch(0.93, 0.075, hue),
				boxShadow: `0 ${Math.round(size / 8)}px ${Math.round(size / 3)}px rgba(4,4,20,0.5)`,
				overflow: "hidden",
				...(tilt ? { transform: `rotate(${tilt}deg)` } : {}),
			}}
		>
			{isImageData(logo) ? (
				<img
					alt=""
					height={inner}
					src={logo}
					style={{
						width: inner,
						height: inner,
						objectFit: "contain",
						borderRadius: Math.round(size * 0.12),
					}}
					width={inner}
				/>
			) : (
				<span
					style={{
						display: "flex",
						fontSize: Math.round(size * 0.58),
						fontWeight: 600,
						lineHeight: 1,
						color: oklch(0.46, 0.15, hue),
					}}
				>
					{(name.trim()[0] ?? "U").toUpperCase()}
				</span>
			)}
		</div>
	);
}

/** A picture with round corners and a shadow, cropped to fill its box. */
export function Picture({
	height,
	radius = 28,
	src,
	width,
}: {
	height: number;
	radius?: number;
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
				borderRadius: radius,
				overflow: "hidden",
				background: INK.skyMid,
				boxShadow: "0 28px 70px rgba(2,3,16,0.6)",
			}}
		>
			<img
				alt=""
				height={height}
				src={src}
				style={{ width, height, objectFit: "cover" }}
				width={width}
			/>
		</div>
	);
}

/** The line height of a point, as a multiple of its font size. */
export const POINT_LEADING = 1.3;
export const POINT_GAP = 14;

/** Key points, each with a mark in the slide's accent. */
export function Points({
	color = INK.textSoft,
	items,
	mark,
	size,
}: {
	color?: string;
	/** Each point with the number of lines it may take. */
	items: { lines: number; text: string }[];
	/** The colour of the mark before each point. */
	mark: string;
	size: number;
}) {
	const dot = Math.round(size * 0.38);
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: POINT_GAP }}>
			{items.map((item) => (
				<div
					key={item.text}
					style={{ display: "flex", alignItems: "flex-start", gap: 20 }}
				>
					<span
						style={{
							display: "flex",
							flexShrink: 0,
							width: dot,
							height: dot,
							marginTop: Math.round((size * POINT_LEADING - dot) / 2),
							borderRadius: Math.round(dot * 0.3),
							background: mark,
						}}
					/>
					<span
						style={{
							...clamp(item.lines),
							flex: 1,
							fontSize: size,
							lineHeight: POINT_LEADING,
							color,
						}}
					>
						{item.text}
					</span>
				</div>
			))}
		</div>
	);
}

/** The indent of a point's text: its mark and the gap after it. */
export function pointIndent(size: number): number {
	return Math.round(size * 0.38) + 20;
}
