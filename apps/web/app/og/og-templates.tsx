import { LOGO_DATA_URI } from "@updatenight/carousel/logo";
import { CLAMP, Clock } from "@updatenight/carousel/night/clock";
import {
	AccentText,
	BrandRow,
	DISPLAY,
	Eyebrow,
	Fact,
	SITE_NAME,
	Sky,
	Tile,
} from "@updatenight/carousel/night/parts";
import { fitTitle, hueFor, INK } from "@updatenight/carousel/night/theme";
import { SITE_HOST } from "@/src/lib/site";
import { FootRow } from "./og-foot";

export { compact } from "@updatenight/carousel/night/theme";
export { OgCampaign, OgDeal, OgReferral } from "./og-templates-deals";
export { OgDocs } from "./og-templates-docs";
export { OgCollection, OgProfile } from "./og-templates-people";

// One template per kind of page. Each takes plain data, so a route only
// fetches its entry and picks a template. Every number shown must be real:
// leave a field out when the data does not have it.

const KIND_LABELS: Record<string, string> = {
	tool: "Tool",
	skill: "Agent skill",
	mcp: "MCP server",
	"component-library": "Component library",
	component: "Component",
	project: "Project",
};

/** The site card: home, pricing, about and any page with no card of its own. */
export function OgSite({
	seed = "home",
	subtitle,
	title,
}: {
	/** Picks the sky: the id of what the card is about. */
	seed?: string;
	subtitle?: string;
	title?: string;
}) {
	return (
		<Sky seed={seed}>
			<Clock right={72} size={160} top={70} />
			<div style={{ display: "flex", alignItems: "center", gap: 16 }}>
				{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
				<img
					alt={SITE_NAME}
					height={34}
					src={LOGO_DATA_URI}
					style={{ width: 34, height: 34 }}
					width={34}
				/>
				{title ? (
					<span
						style={{
							display: "flex",
							fontSize: 27,
							fontWeight: 600,
							letterSpacing: "-0.02em",
						}}
					>
						{SITE_NAME}
					</span>
				) : (
					<Eyebrow>The social network for builders</Eyebrow>
				)}
			</div>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					gap: 20,
					marginBottom: 24,
				}}
			>
				{title ? (
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							maxWidth: 880,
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
				) : (
					<div
						style={{
							...DISPLAY,
							display: "flex",
							gap: 30,
							fontSize: 176,
							lineHeight: 0.86,
						}}
					>
						<span style={{ display: "flex" }}>Update</span>
						<AccentText>Night</AccentText>
					</div>
				)}
				<div
					style={{
						...CLAMP,
						maxWidth: 760,
						fontSize: 31,
						fontWeight: 500,
						lineHeight: 1.3,
						color: "rgba(255,255,255,0.78)",
						lineClamp: 2,
					}}
				>
					{subtitle ?? "Show what you're building. See what others ship."}
				</div>
			</div>
			<FootRow />
		</Sky>
	);
}

/** A tool, skill, MCP server, component library or component. */
export function OgEntry({
	facts = [],
	kind,
	logo,
	maker,
	name,
	seed,
	tagline,
}: {
	/** Up to three short real facts, such as "12.4k stars" or "Open source". */
	facts?: string[];
	kind: string;
	logo?: string;
	/** Who makes it, or the library a component belongs to. */
	maker?: string;
	name: string;
	/** Picks the sky: the address of the entry. */
	seed: string;
	tagline?: string;
}) {
	const hue = hueFor(name);
	return (
		<Sky seed={seed}>
			<BrandRow label={KIND_LABELS[kind] ?? kind} />
			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 48,
				}}
			>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						gap: 14,
						width: 690,
					}}
				>
					{maker ? (
						<Eyebrow color="rgba(255,255,255,0.82)">{maker}</Eyebrow>
					) : null}
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							fontSize: fitTitle(
								name,
								[
									[11, 136],
									[17, 108],
									[30, 84],
								],
								68
							),
							lineHeight: 0.94,
							lineClamp: 2,
						}}
					>
						{name}
					</div>
					{tagline ? (
						<div
							style={{
								...CLAMP,
								fontSize: 30,
								fontWeight: 500,
								lineHeight: 1.32,
								color: "rgba(255,255,255,0.76)",
								lineClamp: 2,
							}}
						>
							{tagline}
						</div>
					) : null}
				</div>
				<div style={{ display: "flex", marginRight: 28 }}>
					<Tile hue={hue} logo={logo} name={name} size={268} tilt={4} />
				</div>
			</div>
			<FootRow>
				{facts.slice(0, 3).map((fact) => (
					<Fact key={fact}>{fact}</Fact>
				))}
			</FootRow>
		</Sky>
	);
}

/** A news story: the headline as a front page, with its picture when it has one. */
export function OgNews({
	category,
	date,
	image,
	seed,
	source,
	title,
}: {
	category?: string;
	/** Already formatted, for example "29 Nov 2026". */
	date?: string;
	image?: string;
	/** Picks the sky: the id of the story. */
	seed: string;
	source: string;
	title: string;
}) {
	const wide = !image;
	const size = wide
		? fitTitle(
				title,
				[
					[46, 88],
					[80, 70],
				],
				58
			)
		: fitTitle(
				title,
				[
					[34, 70],
					[62, 58],
				],
				48
			);
	return (
		<Sky seed={seed}>
			{image ? (
				<div
					style={{
						position: "absolute",
						top: 106,
						right: 76,
						width: 430,
						height: 330,
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						borderRadius: 26,
						background: INK.paper,
						boxShadow: "0 34px 80px rgba(4,4,20,0.6)",
						transform: "rotate(3deg)",
					}}
				>
					{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
					<img
						alt=""
						height={312}
						src={image}
						style={{
							width: 412,
							height: 312,
							objectFit: "cover",
							borderRadius: 18,
						}}
						width={412}
					/>
				</div>
			) : null}
			<BrandRow suffix="News" />
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					gap: 26,
					width: wide ? 1010 : 590,
				}}
			>
				<div style={{ display: "flex", alignItems: "center", gap: 14 }}>
					<div
						style={{
							display: "flex",
							width: 44,
							height: 8,
							borderRadius: 4,
							background: INK.accent,
						}}
					/>
					<Eyebrow color={INK.accent}>{category ?? "News"}</Eyebrow>
				</div>
				<div
					style={{
						...DISPLAY,
						...CLAMP,
						fontSize: size,
						fontWeight: 700,
						lineHeight: 1,
						lineClamp: wide ? 3 : 4,
					}}
				>
					{title}
				</div>
			</div>
			<div style={{ display: "flex", alignItems: "center", gap: 16 }}>
				<Tile hue={hueFor(source)} name={source} radius={12} size={46} />
				<span
					style={{
						...CLAMP,
						maxWidth: 540,
						fontSize: 25,
						fontWeight: 600,
						lineClamp: 1,
					}}
				>
					{source}
				</span>
				{date ? (
					<span
						style={{
							display: "flex",
							flexShrink: 0,
							fontSize: 23,
							fontWeight: 500,
							color: "rgba(255,255,255,0.72)",
						}}
					>
						{date}
					</span>
				) : null}
				<span
					style={{
						display: "flex",
						flexShrink: 0,
						marginLeft: 8,
						fontSize: 22,
						fontWeight: 500,
						color: "rgba(255,255,255,0.72)",
					}}
				>
					{SITE_HOST}
				</span>
			</div>
		</Sky>
	);
}
