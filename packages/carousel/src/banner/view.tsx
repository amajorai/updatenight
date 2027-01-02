import { CLAMP, Clock } from "../night/clock";
import { BrandRow, DISPLAY, Sky } from "../night/parts";
import { INK, seeded } from "../night/theme";
import { isImageData } from "../picture";
import type { ImageData } from "../types";
import { bannerHeadline, bannerLook, bannerTiles } from "./look";
import { LogoCluster, Photo, photoSize, TileRow } from "./pieces";
import {
	bottomPad,
	DATE,
	type HeadlineFit,
	headlineFit,
	INNER,
	PAD_TOP,
	PAD_X,
	ROW,
	SIDE_GAP,
	SIDE_TILE,
} from "./room";
import type { BannerInput, BannerTile } from "./types";

// The banner of a newsletter issue: its day, its top story and the pictures
// and logos of what is in it, on the night sky of the share images. It is
// seen at 340 px wide on a phone, so the words are few and large.

/** The side of the pictures, beside the words and under the brand. */
const SIDE = { height: 470, top: 108, width: 500 } as const;
/** The pile is as high as its side: one on the other, less what is covered. */
const PILE = { cover: 46, first: 310, second: 206 } as const;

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
					room={PILE.second}
					src={second}
					style={{
						alignSelf: side === "left" ? "flex-end" : "flex-start",
						marginBottom: -PILE.cover,
					}}
					tilt={-(tilts[1] ?? 3)}
					width={330}
				/>
			) : null}
			{first ? (
				<Photo room={PILE.first} src={first} tilt={tilts[0] ?? 3} width={490} />
			) : null}
		</div>
	);
}

/** The day, and the top story under it. */
function Words({
	date,
	fit,
	headline,
}: {
	date: string;
	fit: HeadlineFit;
	headline: string;
}) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap: DATE.gap,
				width: fit.width,
			}}
		>
			<div
				style={{
					...DISPLAY,
					display: "flex",
					fontSize: DATE.size,
					lineHeight: DATE.line,
					color: INK.date,
				}}
			>
				{date}
			</div>
			<div
				style={{
					...DISPLAY,
					...CLAMP,
					textWrap: "balance",
					fontSize: fit.size,
					fontWeight: 700,
					lineHeight: 1,
					lineClamp: fit.lines,
				}}
			>
				{headline}
			</div>
		</div>
	);
}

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
	const { layout, seed, sky } = bannerLook(input);
	const headline = bannerHeadline(input.headline);
	const random = seeded(seed);
	const tilts = [2 + random() * 2.5, 2 + random() * 3];
	const beside = layout === "left" || layout === "right" ? layout : undefined;
	const sideTiles =
		beside !== undefined && pictures.length > 0 && tiles.length > 0;
	const fit = headlineFit(layout, headline);
	const words = <Words date={input.date} fit={fit} headline={headline} />;
	return (
		<Sky
			padding={`${PAD_TOP}px ${PAD_X}px ${bottomPad(layout, sideTiles)}px`}
			seed={sky}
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
						// Over the light of the clock, which reaches the words.
						position: "relative",
						display: "flex",
						flexDirection: "column",
						flexGrow: 1,
						justifyContent: "center",
						gap: SIDE_GAP,
						...(layout === "left" ? { marginLeft: INNER - fit.width } : {}),
					}}
				>
					{words}
					{sideTiles ? (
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
