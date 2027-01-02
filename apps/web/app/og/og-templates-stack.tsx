import { CLAMP } from "@updatenight/carousel/night/clock";
import {
	BrandRow,
	DISPLAY,
	Fact,
	Sky,
	Tile,
} from "@updatenight/carousel/night/parts";
import { fitTitle, hueFor } from "@updatenight/carousel/night/theme";
import { FootRow } from "./og-foot";

/** How many items of a stack its card draws. */
export const OG_STACK_TILES = 6;

const TILE = 76;
const TILTS = [-6, 4, -3, 5, -4, 3];

/** A shared stack: its title, who shared it and its first items by name. */
export function OgStack({
	count,
	items,
	owner,
	seed,
	title,
}: {
	/** Already worded, for example "8 items". */
	count: string;
	/** The first items of the stack, in its order. Up to six are drawn. */
	items: { id: string; logo?: string; name: string }[];
	owner: string;
	/** Picks the sky: the id of the stack. */
	seed: string;
	title: string;
}) {
	return (
		<Sky seed={seed}>
			<BrandRow label="Stack" />
			<div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
				<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							maxWidth: 1056,
							fontSize: fitTitle(
								title,
								[
									[18, 116],
									[32, 92],
								],
								72
							),
							lineHeight: 0.95,
							lineClamp: 2,
						}}
					>
						{title}
					</div>
					<div
						style={{
							...CLAMP,
							maxWidth: 1000,
							fontSize: 31,
							fontWeight: 500,
							lineHeight: 1.25,
							color: "rgba(255,255,255,0.76)",
							lineClamp: 1,
						}}
					>
						{`by ${owner}`}
					</div>
				</div>
				<div style={{ display: "flex", alignItems: "flex-start", gap: 26 }}>
					{items.slice(0, OG_STACK_TILES).map((item, i) => (
						<div
							key={item.id}
							style={{
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 8,
								width: 150,
							}}
						>
							<Tile
								hue={hueFor(item.name)}
								logo={item.logo}
								name={item.name}
								size={TILE}
								tilt={TILTS[i]}
							/>
							<div
								style={{
									...CLAMP,
									maxWidth: 150,
									fontSize: 20,
									fontWeight: 500,
									lineHeight: 1.25,
									color: "rgba(255,255,255,0.82)",
									lineClamp: 1,
								}}
							>
								{item.name}
							</div>
						</div>
					))}
				</div>
			</div>
			<FootRow>
				<Fact>{count}</Fact>
			</FootRow>
		</Sky>
	);
}
