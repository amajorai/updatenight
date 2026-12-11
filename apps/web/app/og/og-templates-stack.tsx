import { BrandRow, DISPLAY, Fact, FootRow, Sky, Tile } from "./og-parts";
import { CLAMP } from "./og-templates-shared";
import { fitTitle, hueFor } from "./og-theme";

/** How many items of a stack its card draws. */
export const OG_STACK_TILES = 6;

const TILE = 104;
const TILTS = [-6, 4, -3, 5, -4, 3];

/** A shared stack: its title, who shared it and its first items by name. */
export function OgStack({
	count,
	items,
	owner,
	title,
}: {
	/** Already worded, for example "8 items". */
	count: string;
	/** The first items of the stack, in its order. Up to six are drawn. */
	items: { id: string; logo?: string; name: string }[];
	owner: string;
	title: string;
}) {
	const hue = hueFor(title);
	return (
		<Sky glowAt={36} hue={hue} padding="56px 72px 48px">
			<BrandRow label="Stack" />
			<div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
				<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							display: "flex",
							maxWidth: 1040,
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
							display: "flex",
							maxWidth: 1000,
							fontSize: 31,
							fontWeight: 500,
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
								gap: 14,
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
									display: "flex",
									maxWidth: 150,
									fontSize: 20,
									fontWeight: 500,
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
