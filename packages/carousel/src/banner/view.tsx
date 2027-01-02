import { type Box, citySvg, starsSvg, svgUri } from "../night/art";
import { CLAMP, Clock } from "../night/clock";
import { BrandRow, DISPLAY, Sky } from "../night/parts";
import { fitTitle, oklch, seeded } from "../night/theme";
import { isImageData } from "../picture";
import type { ImageData } from "../types";
import {
	type BannerLook,
	bannerHeadline,
	bannerLook,
	bannerTiles,
} from "./look";
import { LogoCluster, Photo, photoSize, TileRow } from "./pieces";
import { BANNER_SIZE, type BannerInput, type BannerTile } from "./types";

// The banner of a newsletter issue: its day, its top story and the pictures
// and logos of what is in it, on the night sky of the share images. It is
// seen at 340 px wide on a phone, so the words are few and large.

const PAD_X = 60;
const PAD_TOP = 44;
const PAD_BOTTOM = 40;
const INNER = BANNER_SIZE.width - 2 * PAD_X;
const TEXT_WIDTH = 540;
/** The side of the pictures, beside the words and under the brand. */
const SIDE = { height: 470, top: 108, width: 500 } as const;
const SIDE_TILE = { gap: 18, size: 88 } as const;
const ROW = { gap: 24, height: 212, most: 190, photo: 356 } as const;
/** Steps of [letters, font size] for the headline beside and above pictures. */
const NARROW_STEPS: [number, number][] = [
	[36, 84],
	[58, 74],
	[84, 66],
];
const WIDE_STEPS: [number, number][] = [
	[44, 92],
	[76, 78],
];

/** Two pictures as a small pile: the headline's own lies on top. */
function Pile({
	pictures,
	side,
	tilts,
}: {
	pictures: ImageData[];
	side: "left" | "right";
	tilts: number[];
}) {
	const [first, second] = pictures;
	return (
		<div
			style={{
				width: SIDE.width,
				display: "flex",
				flexDirection: "column",
				alignItems: side === "left" ? "flex-start" : "flex-end",
			}}
		>
			{second ? (
				<Photo
					room={230}
					src={second}
					style={{
						alignSelf: side === "left" ? "flex-end" : "flex-start",
						marginBottom: -46,
					}}
					tilt={-(tilts[1] ?? 3)}
					width={330}
				/>
			) : null}
			{first ? (
				<Photo room={320} src={first} tilt={tilts[0] ?? 3} width={490} />
			) : null}
		</div>
	);
}

/** The day in the colour of the issue, and the top story under it. */
function Words({
	date,
	headline,
	hue,
	lines,
	size,
	width,
}: {
	date: string;
	headline: string;
	hue: number;
	lines: number;
	size: number;
	width: number;
}) {
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 14, width }}>
			<div
				style={{
					...DISPLAY,
					display: "flex",
					fontSize: 42,
					lineHeight: 1.1,
					color: oklch(0.88, 0.13, hue),
				}}
			>
				{date}
			</div>
			<div
				style={{
					...DISPLAY,
					...CLAMP,
					textWrap: "balance",
					fontSize: size,
					fontWeight: 700,
					lineHeight: 1,
					lineClamp: lines,
				}}
			>
				{headline}
			</div>
		</div>
	);
}

/** Where the words stand, so no star shines between their letters. */
const LABEL: Box = [BANNER_SIZE.width - PAD_X - 210, 30, 230, 64];
const CLEAR: Record<BannerLook["layout"], Box> = {
	below: [PAD_X - 12, 20, INNER, 370],
	left: [BANNER_SIZE.width - PAD_X - TEXT_WIDTH - 12, 20, 570, 420],
	plain: [PAD_X - 12, 20, 820, 420],
	right: [PAD_X - 12, 20, 570, 420],
};
const GLOW: Record<BannerLook["layout"], number> = {
	below: 50,
	left: 76,
	plain: 72,
	right: 24,
};

/**
 * One row from edge to edge under the headline. The logos take what the
 * pictures leave, and the gaps are even, so there is no hole in it.
 */
function BelowRow({
	pictures,
	seed,
	tiles,
	tilts,
}: {
	pictures: ImageData[];
	seed: number;
	tiles: BannerTile[];
	tilts: number[];
}) {
	const used = pictures.reduce(
		(sum, src) => sum + photoSize(src, ROW.photo, ROW.height).width + ROW.gap,
		0
	);
	const shown = pictures.length > 1 ? tiles.slice(0, 3) : tiles;
	const room = INNER - used - (shown.length - 1) * ROW.gap;
	const size = Math.min(ROW.most, Math.floor(room / Math.max(1, shown.length)));
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				height: ROW.height,
			}}
		>
			{pictures.map((src, index) => (
				<Photo
					key={src.slice(-64)}
					room={ROW.height}
					src={src}
					tilt={(tilts[index] ?? 2) * (index === 0 ? -0.6 : 0.6)}
					width={ROW.photo}
				/>
			))}
			{shown.length > 0 ? (
				<TileRow gap={ROW.gap} seed={seed} size={size} tiles={shown} />
			) : null}
		</div>
	);
}

export function BannerView(input: BannerInput) {
	const pictures = input.pictures.filter(isImageData).slice(0, 2);
	const tiles = bannerTiles(input.tiles);
	const { hue, layout, seed } = bannerLook(input);
	const headline = bannerHeadline(input.headline);
	const random = seeded(seed);
	const tilts = [2 + random() * 2.5, 2 + random() * 3];
	const beside = layout === "left" || layout === "right" ? layout : undefined;
	const words = (
		<Words
			date={input.date}
			headline={headline}
			hue={hue}
			lines={beside ? 5 : 3}
			size={
				layout === "below"
					? fitTitle(headline, WIDE_STEPS, 64)
					: fitTitle(headline, NARROW_STEPS, 56)
			}
			width={
				{ below: INNER, left: TEXT_WIDTH, plain: 780, right: TEXT_WIDTH }[
					layout
				]
			}
		/>
	);
	return (
		<Sky
			art={
				// biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM
				<img
					alt=""
					height={260}
					src={svgUri(citySvg(1 + (seed % 9973)))}
					style={{
						position: "absolute",
						left: 0,
						bottom: -104,
						width: 1200,
						height: 260,
						...(layout === "left" ? { transform: "scaleX(-1)" } : {}),
					}}
					width={1200}
				/>
			}
			glowAt={GLOW[layout]}
			hue={hue}
			padding={`${PAD_TOP}px ${PAD_X}px ${PAD_BOTTOM}px`}
			stars={svgUri(starsSvg(seed, 1200, 630, 62, 80, [CLEAR[layout], LABEL]))}
		>
			{layout === "plain" ? <Clock right={84} size={210} top={190} /> : null}
			{beside ? (
				<div
					style={{
						position: "absolute",
						top: SIDE.top,
						[beside]: PAD_X - 14,
						width: SIDE.width,
						height: SIDE.height,
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					{pictures.length > 0 ? (
						<Pile pictures={pictures} side={beside} tilts={tilts} />
					) : (
						<LogoCluster mirror={beside === "left"} seed={seed} tiles={tiles} />
					)}
				</div>
			) : null}
			<BrandRow label={input.label} />
			{layout === "below" ? (
				words
			) : (
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						flexGrow: 1,
						justifyContent: "center",
						gap: 44,
						...(layout === "left" ? { marginLeft: INNER - TEXT_WIDTH } : {}),
					}}
				>
					{words}
					{pictures.length > 0 && tiles.length > 0 ? (
						<TileRow {...SIDE_TILE} seed={seed} tiles={tiles} />
					) : null}
				</div>
			)}
			{layout === "below" ? (
				<BelowRow pictures={pictures} seed={seed} tiles={tiles} tilts={tilts} />
			) : null}
		</Sky>
	);
}
