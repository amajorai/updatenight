import type { CSSProperties } from "react";
import { INK, seeded } from "../night/theme";
import { fitPicture, type PictureSize, sizeOf } from "../picture";
import type { ImageData } from "../types";
import type { BannerTile } from "./types";

// What lies on the sky of a banner: pictures on paper and logos on tiles.

export const FRAME = 9;
/** The part of a tile a logo without a ground of its own takes. */
const LOGO_PART = 0.68;
const ROUND = 0.24;

/** The place a picture takes, paper and all, inside a width and a height. */
export function photoSize(
	src: ImageData,
	width: number,
	room: number
): PictureSize {
	const size = fitPicture(sizeOf(src), width - 2 * FRAME, room - 2 * FRAME);
	return { height: size.height + 2 * FRAME, width: size.width + 2 * FRAME };
}

/** A picture on paper, a little turned, in its own shape. */
export function Photo({
	room,
	src,
	style,
	tilt,
	width,
}: {
	/** The most height the picture may take. */
	room: number;
	src: ImageData;
	style?: CSSProperties;
	tilt: number;
	width: number;
}) {
	const outer = photoSize(src, width, room);
	const size = {
		height: outer.height - 2 * FRAME,
		width: outer.width - 2 * FRAME,
	};
	return (
		<div
			style={{
				display: "flex",
				flexShrink: 0,
				padding: FRAME,
				borderRadius: 24,
				background: INK.paper,
				boxShadow: "0 30px 70px rgba(4,4,20,0.6)",
				transform: `rotate(${tilt}deg)`,
				...style,
			}}
		>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={size.height}
				src={src}
				style={{ ...size, borderRadius: 16, objectFit: "cover" }}
				width={size.width}
			/>
		</div>
	);
}

/** A logo on paper, or up to the edge when it has a ground of its own. */
export function LogoTile({
	size,
	tile,
	tilt,
}: {
	size: number;
	tile: BannerTile;
	tilt: number;
}) {
	const edge = Math.max(3, Math.round(size / 36));
	const logo = tile.full
		? { size: size - 2 * edge, round: Math.round(size * ROUND) - edge }
		: { size: Math.round(size * LOGO_PART), round: 0 };
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
				width: size,
				height: size,
				borderRadius: Math.round(size * ROUND),
				background: INK.paper,
				boxShadow: `0 ${Math.round(size / 7)}px ${Math.round(size / 3)}px rgba(4,4,20,0.55)`,
				transform: `rotate(${tilt}deg)`,
			}}
		>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={logo.size}
				src={tile.logo}
				style={{
					width: logo.size,
					height: logo.size,
					borderRadius: logo.round,
					objectFit: "contain",
				}}
				width={logo.size}
			/>
		</div>
	);
}

export function TileRow({
	gap,
	seed,
	size,
	tiles,
}: {
	gap: number;
	seed: number;
	size: number;
	tiles: BannerTile[];
}) {
	const random = seeded(seed);
	return (
		<div style={{ display: "flex", alignItems: "center", gap }}>
			{tiles.map((tile) => (
				<LogoTile
					key={tile.name}
					size={size}
					tile={tile}
					tilt={Math.round(random() * 10 - 5)}
				/>
			))}
		</div>
	);
}

/** Places of the logos as the main art: [left, top, size] for each count. */
const CLUSTERS: Record<number, [number, number, number][]> = {
	2: [
		[14, 30, 226],
		[226, 196, 226],
	],
	3: [
		[20, 12, 200],
		[250, 40, 200],
		[132, 262, 190],
	],
	4: [
		[18, 18, 192],
		[242, 50, 192],
		[36, 240, 192],
		[260, 272, 180],
	],
	5: [
		[36, 16, 190],
		[254, 42, 190],
		[0, 262, 146],
		[168, 284, 146],
		[334, 264, 146],
	],
};
export const CLUSTER = { height: 460, width: 480 } as const;

/** The logos as the main art of a banner without a picture. */
export function LogoCluster({
	mirror,
	seed,
	tiles,
}: {
	mirror: boolean;
	seed: number;
	tiles: BannerTile[];
}) {
	const random = seeded(seed);
	const places = CLUSTERS[tiles.length] ?? [];
	return (
		<div style={{ ...CLUSTER, position: "relative", display: "flex" }}>
			{tiles.map((tile, index) => {
				const [left, top, size] = places[index] ?? [0, 0, 0];
				return (
					<div
						key={tile.name}
						style={{
							position: "absolute",
							display: "flex",
							left: mirror ? CLUSTER.width - left - size : left,
							top,
						}}
					>
						<LogoTile
							size={size}
							tile={tile}
							tilt={Math.round(random() * 14 - 7)}
						/>
					</div>
				);
			})}
		</div>
	);
}
