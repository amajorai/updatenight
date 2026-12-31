import type { CSSProperties, ReactNode } from "react";
import { SITE_HOST } from "@/src/lib/site";
import { LOGO_DATA_URI } from "./logo";
import { citySvg, starsSvg, svgUri } from "./og-art";
import {
	accentWindow,
	CJK_FAMILY,
	INK,
	monogram,
	OG_SIZE,
	oklch,
} from "./og-theme";

// The shared pieces of every share image. takumi needs an explicit display
// on each box and reads inline styles only.

export const SITE_NAME = "Update Night";

/** Bricolage Grotesque, condensed and heavy: names, numerals and prices. */
export const DISPLAY: CSSProperties = {
	fontFamily: `"Bricolage Grotesque", "${CJK_FAMILY}"`,
	fontWeight: 750,
	fontStretch: "78%",
	letterSpacing: "-0.012em",
};

/** Numerals can sit tighter than words. */
export const NUMERAL: CSSProperties = { ...DISPLAY, letterSpacing: "-0.035em" };

const FILL: CSSProperties = {
	position: "absolute",
	top: 0,
	left: 0,
	width: OG_SIZE.width,
	height: OG_SIZE.height,
	display: "flex",
};

const STARS = svgUri(starsSvg(1212));
const CITY = svgUri(citySvg());

/**
 * The night sky every card sits on. `hue` tints the horizon, so a card takes
 * one accent colour from what it is about. `art` replaces the plain city.
 */
export function Sky({
	art,
	children,
	glowAt = 50,
	hue,
	padding = "56px 72px 48px",
	stars = STARS,
}: {
	art?: ReactNode;
	children: ReactNode;
	/** Where the horizon glow sits, in percent from the left. */
	glowAt?: number;
	hue: number;
	padding?: string;
	/** The stars as a picture address, for a card that keeps them off its words. */
	stars?: string;
}) {
	return (
		<div
			style={{
				position: "relative",
				width: "100%",
				height: "100%",
				display: "flex",
				background: INK.skyTop,
				color: "#fff",
				fontFamily: `Geist, "${CJK_FAMILY}"`,
				// One weight is in the CJK font; a made-up bold of it runs together.
				fontSynthesis: "none",
			}}
		>
			<div
				style={{
					...FILL,
					backgroundImage: `linear-gradient(180deg, ${INK.skyTop} 0%, ${INK.skyMid} 46%, ${oklch(0.25, 0.08, 305)} 74%, ${INK.skyLow} 100%)`,
				}}
			/>
			<div
				style={{
					...FILL,
					backgroundImage: `radial-gradient(70% 55% at 80% 14%, ${oklch(0.42, 0.1, 280, 0.5)}, rgba(0,0,0,0) 70%)`,
				}}
			/>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={OG_SIZE.height}
				src={stars}
				style={FILL}
				width={OG_SIZE.width}
			/>
			<div
				style={{
					...FILL,
					backgroundImage: `radial-gradient(85% 34% at ${glowAt}% 100%, ${oklch(0.66, 0.2, hue, 0.5)} 0%, rgba(0,0,0,0) 70%)`,
				}}
			/>
			<div
				style={{
					...FILL,
					backgroundImage: `radial-gradient(40% 48% at ${glowAt}% 100%, ${oklch(0.8, 0.19, hue, 0.6)} 0%, ${oklch(0.66, 0.2, hue, 0.2)} 48%, rgba(0,0,0,0) 74%)`,
				}}
			/>
			{art ?? (
				// biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM
				<img
					alt=""
					height={260}
					src={CITY}
					style={{
						position: "absolute",
						left: 0,
						bottom: -104,
						width: 1200,
						height: 260,
					}}
					width={1200}
				/>
			)}
			<div
				style={{
					...FILL,
					flexDirection: "column",
					justifyContent: "space-between",
					padding,
				}}
			>
				{children}
			</div>
		</div>
	);
}

/** Logo and site name on the left, what the card is about on the right. */
export function BrandRow({
	label,
	suffix,
}: {
	label?: string;
	suffix?: string;
}) {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: 14 }}>
				{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
				<img
					alt={SITE_NAME}
					height={34}
					src={LOGO_DATA_URI}
					style={{ width: 34, height: 34 }}
					width={34}
				/>
				<span
					style={{ fontSize: 27, fontWeight: 600, letterSpacing: "-0.02em" }}
				>
					{SITE_NAME}
					{suffix ? ` ${suffix}` : ""}
				</span>
			</div>
			{label ? <Eyebrow>{label}</Eyebrow> : null}
		</div>
	);
}

export function Eyebrow({
	children,
	color,
}: {
	children: ReactNode;
	color?: string;
}) {
	return (
		<span
			style={{
				display: "flex",
				fontSize: 20,
				fontWeight: 600,
				letterSpacing: "0.14em",
				textTransform: "uppercase",
				color: color ?? "rgba(255,255,255,0.62)",
			}}
		>
			{children}
		</span>
	);
}

/** The address on the left, facts about the page on the right. */
export function FootRow({ children }: { children?: ReactNode }) {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
			}}
		>
			<span
				style={{
					display: "flex",
					fontSize: 22,
					fontWeight: 500,
					color: "rgba(255,255,255,0.55)",
				}}
			>
				{SITE_HOST}
			</span>
			<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
				{children}
			</div>
		</div>
	);
}

/** A small fact: "12.4k stars", "Open source". Only pass real values. */
export function Fact({ children }: { children: ReactNode }) {
	return (
		<span
			style={{
				display: "flex",
				alignItems: "center",
				padding: "8px 18px",
				borderRadius: 9999,
				background: "rgba(10,10,30,0.55)",
				border: "1px solid rgba(255,255,255,0.16)",
				fontSize: 21,
				fontWeight: 500,
				color: "rgba(255,255,255,0.86)",
			}}
		>
			{children}
		</span>
	);
}

/**
 * The square tile for an entry: its logo on paper, or its first letter on
 * the entry's hue. The same look as the directory monograms.
 */
export function Tile({
	hue,
	logo,
	name,
	radius,
	size,
	tilt = 0,
	tone = "light",
}: {
	hue: number;
	/** An https URL on our own storage or a data URI. Leave out when unsure. */
	logo?: string;
	name: string;
	radius?: number;
	size: number;
	tilt?: number;
	/** Light on the night sky, deep on paper. */
	tone?: "deep" | "light";
}) {
	const light = tone === "light";
	const round = radius ?? Math.round(size * 0.24);
	let tileBackground = oklch(0.4, 0.12, hue);
	if (logo) {
		tileBackground = INK.paper;
	} else if (light) {
		tileBackground = oklch(0.93, 0.075, hue);
	}
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				width: size,
				height: size,
				borderRadius: round,
				background: tileBackground,
				border: `${Math.max(2, Math.round(size / 60))}px solid ${logo || light ? "rgba(255,255,255,0.92)" : oklch(0.4, 0.12, hue)}`,
				boxShadow: `0 ${Math.round(size / 8)}px ${Math.round(size / 3)}px rgba(4,4,20,0.55)`,
				...(tilt ? { transform: `rotate(${tilt}deg)` } : {}),
				flexShrink: 0,
				overflow: "hidden",
			}}
		>
			{logo ? (
				// biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM
				<img
					alt=""
					height={Math.round(size * 0.66)}
					src={logo}
					style={{
						width: Math.round(size * 0.66),
						height: Math.round(size * 0.66),
						objectFit: "contain",
					}}
					width={Math.round(size * 0.66)}
				/>
			) : (
				<span
					style={{
						...DISPLAY,
						display: "flex",
						fontSize: Math.round(size * 0.62),
						lineHeight: 1,
						color: light ? oklch(0.46, 0.15, hue) : oklch(0.94, 0.09, hue),
					}}
				>
					{monogram(name)}
				</span>
			)}
		</div>
	);
}

/** Words painted with one quarter of the 2026 accent (amber to pink). */
export function AccentText({
	children,
	style,
}: {
	children: ReactNode;
	style?: CSSProperties;
}) {
	return (
		<span
			style={{
				display: "flex",
				backgroundImage: accentWindow(0),
				backgroundClip: "text",
				color: "transparent",
				...style,
			}}
		>
			{children}
		</span>
	);
}
