import { INK, oklch } from "../theme";
import type { ImageData } from "../types";
import { clamp, Tile } from "./parts";

// The picture of a tool without a cover, and the rail beside a square's
// cover.

export const RAIL_GAP = 24;
export const RAIL_WIDTH = 188;

/** The picture of an entry without a cover: its tile on its own colour. */
export function Poster({
	height,
	hue,
	logo,
	name,
	width,
}: {
	height: number;
	hue: number;
	logo?: ImageData;
	name: string;
	width: number;
}) {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
				width,
				height,
				borderRadius: 28,
				backgroundImage: `radial-gradient(60% 80% at 20% 0%, ${oklch(0.62, 0.17, hue, 0.9)} 0%, ${oklch(0.62, 0.17, hue, 0)} 70%), linear-gradient(135deg, ${oklch(0.4, 0.13, hue)} 0%, ${oklch(0.24, 0.09, hue + 40)} 100%)`,
				boxShadow: "0 28px 70px rgba(2,3,16,0.6)",
			}}
		>
			<Tile
				hue={hue}
				logo={logo}
				name={name}
				size={Math.round(height * 0.52)}
				tilt={-4}
			/>
		</div>
	);
}

/** The maker's tile and the facts, in a column beside a square's cover. */
export function Rail({
	facts,
	height,
	hue,
	logo,
	name,
}: {
	facts: string[];
	height: number;
	hue: number;
	logo?: ImageData;
	name: string;
}) {
	const gap = 14;
	const shown = facts.slice(0, 2);
	const factHeight = Math.floor((height - RAIL_WIDTH - gap * 2) / 2);
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap,
				width: RAIL_WIDTH,
				height,
			}}
		>
			<Tile hue={hue} logo={logo} name={name} size={RAIL_WIDTH} />
			{shown.map((fact) => (
				<span
					key={fact}
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						height: factHeight,
						padding: "0 14px",
						borderRadius: 22,
						background: INK.lift,
						textAlign: "center",
					}}
				>
					<span
						style={{
							...clamp(2),
							fontSize: 26,
							fontWeight: 500,
							lineHeight: 1.2,
							color: INK.textSoft,
						}}
					>
						{fact}
					</span>
				</span>
			))}
		</div>
	);
}
