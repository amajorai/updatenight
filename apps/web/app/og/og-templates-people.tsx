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

/** A publisher or a person: who they are and a few things they make. */
export function OgProfile({
	avatar,
	entries = [],
	line,
	name,
	role,
	seed,
}: {
	avatar?: string;
	/** Names (and logos) of up to five things they list. */
	entries?: { logo?: string; name: string }[];
	/** One real line, for example "14 tools and 3 MCP servers". */
	line?: string;
	name: string;
	role: "Publisher" | "Maker";
	/** Picks the sky: the handle or address of the profile. */
	seed: string;
}) {
	const hue = hueFor(name);
	return (
		<Sky seed={seed}>
			<BrandRow label={role} />
			<div style={{ display: "flex", alignItems: "center", gap: 44 }}>
				<Tile
					hue={hue}
					logo={avatar}
					name={name}
					radius={role === "Maker" ? 104 : 48}
					size={208}
				/>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						gap: 14,
						width: 780,
					}}
				>
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							fontSize: fitTitle(
								name,
								[
									[14, 124],
									[24, 96],
								],
								76
							),
							lineHeight: 0.95,
							lineClamp: 2,
						}}
					>
						{name}
					</div>
					{line ? (
						<div
							style={{
								...CLAMP,
								fontSize: 31,
								fontWeight: 500,
								color: "rgba(255,255,255,0.76)",
								lineClamp: 1,
							}}
						>
							{line}
						</div>
					) : null}
				</div>
			</div>
			<FootRow>
				{entries.slice(0, 5).map((entry) => (
					<Tile
						hue={hueFor(entry.name)}
						key={entry.name}
						logo={entry.logo}
						name={entry.name}
						radius={16}
						size={62}
					/>
				))}
			</FootRow>
		</Sky>
	);
}

/** A list page: a category, "Alternatives to X", a kind's directory. */
export function OgCollection({
	count,
	entries,
	eyebrow,
	title,
}: {
	/** Already worded, for example "38 tools". Leave out for an empty list. */
	count?: string;
	/** The first entries of the list, in its order. Up to six are drawn. */
	entries: { logo?: string; name: string }[];
	eyebrow: string;
	title: string;
}) {
	const shown = entries.slice(0, 6);
	const tilts = [-7, 4, -3, 6, -5, 3];
	const lifts = [10, -14, 6, -8, 12, -4];
	return (
		<Sky seed={title}>
			<BrandRow label={eyebrow} />
			<div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
				<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							maxWidth: 1000,
							fontSize: fitTitle(
								title,
								[
									[18, 124],
									[30, 100],
								],
								80
							),
							lineHeight: 0.95,
							lineClamp: 2,
						}}
					>
						{title}
					</div>
				</div>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						gap: 26,
						height: 128,
					}}
				>
					{shown.map((entry, i) => (
						<div
							key={entry.name}
							style={{ display: "flex", marginTop: lifts[i] ?? 0 }}
						>
							<Tile
								hue={hueFor(entry.name)}
								logo={entry.logo}
								name={entry.name}
								size={112}
								tilt={tilts[i]}
							/>
						</div>
					))}
				</div>
			</div>
			<FootRow>{count ? <Fact>{count}</Fact> : null}</FootRow>
		</Sky>
	);
}
