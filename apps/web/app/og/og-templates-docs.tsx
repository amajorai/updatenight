import { CLAMP } from "@updatenight/carousel/night/clock";
import { BrandRow, DISPLAY, Sky } from "@updatenight/carousel/night/parts";
import { fitTitle } from "@updatenight/carousel/night/theme";
import { FootRow } from "./og-foot";

/** A page of the docs: its title and its description. */
export function OgDocs({
	description,
	seed,
	title,
}: {
	description?: string;
	/** Picks the sky: the address of the page. */
	seed: string;
	title: string;
}) {
	return (
		<Sky seed={seed}>
			<BrandRow suffix="Docs" />
			<div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
				<div
					style={{
						...DISPLAY,
						...CLAMP,
						maxWidth: 1000,
						fontSize: fitTitle(
							title,
							[
								[22, 120],
								[40, 92],
							],
							76
						),
						lineHeight: 0.95,
						lineClamp: 2,
					}}
				>
					{title}
				</div>
				{description ? (
					<div
						style={{
							...CLAMP,
							maxWidth: 900,
							fontSize: 31,
							fontWeight: 500,
							lineHeight: 1.3,
							color: "rgba(255,255,255,0.78)",
							lineClamp: 3,
						}}
					>
						{description}
					</div>
				) : null}
			</div>
			<FootRow />
		</Sky>
	);
}
