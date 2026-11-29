import { LOGO_DATA_URI } from "./logo";
import { clockSvg, moonsSvg, singaporeSvg, svgUri } from "./og-art";
import {
	AccentText,
	BrandRow,
	DISPLAY,
	Eyebrow,
	Fact,
	FootRow,
	NUMERAL,
	SITE_HOST,
	SITE_NAME,
	Sky,
	Tile,
} from "./og-parts";
import { fitTitle, hueFor, INK, oklch } from "./og-theme";

export { compact } from "./og-theme";

// One template per kind of page. Each takes plain data, so a route only
// fetches its entry and picks a template. Every number shown must be real:
// leave a field out when the data does not have it.

const CLOCK = svgUri(clockSvg(240));
const SINGAPORE = svgUri(singaporeSvg());
const MOONS = svgUri(moonsSvg(1, 1056, 150));

const KIND_LABELS: Record<string, string> = {
	tool: "Tool",
	skill: "Agent skill",
	mcp: "MCP server",
	"component-library": "Component library",
	component: "Component",
};

const CLAMP = { textOverflow: "ellipsis", overflow: "hidden" } as const;

function Clock({
	right,
	size,
	top,
}: {
	right: number;
	size: number;
	top: number;
}) {
	return (
		<div
			style={{
				position: "absolute",
				top,
				right,
				width: size,
				height: size,
				display: "flex",
			}}
		>
			<div
				style={{
					position: "absolute",
					top: -size * 0.6,
					left: -size * 0.6,
					width: size * 2.2,
					height: size * 2.2,
					display: "flex",
					backgroundImage: `radial-gradient(50% 50% at 50% 50%, ${oklch(0.9, 0.06, 85, 0.3)} 0%, ${oklch(0.7, 0.12, 300, 0.14)} 45%, rgba(0,0,0,0) 70%)`,
				}}
			/>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={size}
				src={CLOCK}
				style={{ width: size, height: size }}
				width={size}
			/>
		</div>
	);
}

/** The site card: home, pricing, about and any page with no card of its own. */
export function OgSite({
	subtitle,
	title,
}: {
	subtitle?: string;
	title?: string;
}) {
	return (
		<Sky glowAt={32} hue={351.9}>
			<Clock right={96} size={170} top={70} />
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
					<Eyebrow>The AI development directory</Eyebrow>
				)}
			</div>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					gap: 20,
					marginBottom: 54,
				}}
			>
				{title ? (
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							display: "flex",
							maxWidth: 900,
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
						display: "flex",
						maxWidth: 760,
						fontSize: 31,
						fontWeight: 500,
						lineHeight: 1.3,
						color: "rgba(255,255,255,0.78)",
						lineClamp: 2,
					}}
				>
					{subtitle ??
						"Tools, agent skills, MCP servers and components. Find them, save them, see what changed."}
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
	tagline,
}: {
	/** Up to three short real facts, such as "12.4k stars" or "Open source". */
	facts?: string[];
	kind: string;
	logo?: string;
	/** Who makes it, or the library a component belongs to. */
	maker?: string;
	name: string;
	tagline?: string;
}) {
	const hue = hueFor(name);
	return (
		<Sky glowAt={78} hue={hue}>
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
						gap: 18,
						width: 690,
					}}
				>
					{maker ? (
						<Eyebrow color={oklch(0.86, 0.12, hue)}>{maker}</Eyebrow>
					) : null}
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							display: "flex",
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
								display: "flex",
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
	hue,
	image,
	source,
	title,
}: {
	category?: string;
	/** Already formatted, for example "29 Nov 2026". */
	date?: string;
	/** The category's hue; falls back to one from the source name. */
	hue?: number;
	image?: string;
	source: string;
	title: string;
}) {
	const tint = hue ?? hueFor(source);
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
		<Sky
			art={<div style={{ display: "flex" }} />}
			glowAt={wide ? 70 : 24}
			hue={tint}
		>
			{image ? (
				<div
					style={{
						position: "absolute",
						top: 138,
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
							background: oklch(0.8, 0.17, tint),
						}}
					/>
					<Eyebrow color={oklch(0.88, 0.12, tint)}>
						{category ?? "News"}
					</Eyebrow>
				</div>
				<div
					style={{
						...DISPLAY,
						...CLAMP,
						display: "flex",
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
				<span style={{ display: "flex", fontSize: 25, fontWeight: 600 }}>
					{source}
				</span>
				{date ? (
					<span
						style={{
							display: "flex",
							fontSize: 23,
							fontWeight: 500,
							color: "rgba(255,255,255,0.55)",
						}}
					>
						{date}
					</span>
				) : null}
				<span
					style={{
						display: "flex",
						marginLeft: 8,
						fontSize: 22,
						fontWeight: 500,
						color: "rgba(255,255,255,0.45)",
					}}
				>
					{SITE_HOST}
				</span>
			</div>
		</Sky>
	);
}

/** A publisher or a person: who they are and a few things they make. */
export function OgProfile({
	avatar,
	entries = [],
	line,
	name,
	role,
}: {
	avatar?: string;
	/** Names (and logos) of up to five things they list. */
	entries?: { logo?: string; name: string }[];
	/** One real line, for example "14 tools and 3 MCP servers". */
	line?: string;
	name: string;
	role: "Publisher" | "Maker";
}) {
	const hue = hueFor(name);
	return (
		<Sky glowAt={20} hue={hue}>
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
							display: "flex",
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
								display: "flex",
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
	const hue = hueFor(title);
	const shown = entries.slice(0, 6);
	const tilts = [-7, 4, -3, 6, -5, 3];
	const lifts = [10, -14, 6, -8, 12, -4];
	return (
		<Sky glowAt={64} hue={hue} padding="56px 72px 48px">
			<BrandRow label={eyebrow} />
			<div style={{ display: "flex", flexDirection: "column", gap: 30 }}>
				<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
					<div
						style={{
							...DISPLAY,
							...CLAMP,
							display: "flex",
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
						height: 150,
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
								size={128}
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

/** A deals campaign: the /deals poster in one frame. */
export function OgCampaign({
	dates,
	line,
	name,
	tagline,
}: {
	/** Already formatted, for example "1 Dec to 12 Dec". */
	dates: string;
	/** One real line, for example "86 deals in 9 countries". */
	line?: string;
	name: string;
	tagline: string;
}) {
	return (
		<Sky
			art={
				<div
					style={{
						position: "absolute",
						left: 0,
						bottom: 0,
						width: 1200,
						height: 320,
						display: "flex",
					}}
				>
					<div
						style={{
							position: "absolute",
							left: 0,
							bottom: 52,
							width: 1200,
							height: 268,
							display: "flex",
							backgroundImage: `radial-gradient(34% 70% at 30% 100%, ${oklch(0.8, 0.16, 60, 0.5)} 0%, rgba(0,0,0,0) 72%)`,
						}}
					/>
					<div
						style={{
							position: "absolute",
							left: 0,
							bottom: 52,
							width: 1200,
							height: 268,
							display: "flex",
							backgroundImage: `radial-gradient(40% 80% at 66% 100%, ${oklch(0.7, 0.24, 345, 0.6)} 0%, rgba(0,0,0,0) 72%)`,
						}}
					/>
					{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
					<img
						alt=""
						height={260}
						src={SINGAPORE}
						style={{
							position: "absolute",
							left: 0,
							bottom: 52,
							width: 1200,
							height: 260,
						}}
						width={1200}
					/>
					<div
						style={{
							position: "absolute",
							left: 0,
							bottom: 0,
							width: 1200,
							height: 52,
							display: "flex",
							backgroundImage: `linear-gradient(180deg, ${oklch(0.17, 0.045, 275)}, ${oklch(0.11, 0.025, 262)})`,
						}}
					/>
				</div>
			}
			glowAt={58}
			hue={340}
			padding="44px 72px 12px"
		>
			<Clock right={92} size={150} top={54} />
			<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
				<div style={{ display: "flex", alignItems: "center", gap: 14 }}>
					<Eyebrow color="rgba(255,255,255,0.86)">Update Night Deals</Eyebrow>
					<Eyebrow color="rgba(255,255,255,0.35)">/</Eyebrow>
					<Eyebrow>{dates}</Eyebrow>
				</div>
				<AccentText
					style={{
						...NUMERAL,
						marginLeft: -6,
						fontSize: fitTitle(
							name,
							[
								[5, 236],
								[9, 168],
							],
							120
						),
						lineHeight: 0.9,
					}}
				>
					{name}
				</AccentText>
				<div
					style={{
						...CLAMP,
						display: "flex",
						maxWidth: 870,
						fontSize: 27,
						fontWeight: 500,
						lineHeight: 1.25,
						color: "rgba(255,255,255,0.82)",
						lineClamp: 1,
					}}
				>
					{tagline}
				</div>
			</div>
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
						fontSize: 21,
						fontWeight: 500,
						color: "rgba(255,255,255,0.6)",
					}}
				>
					{SITE_HOST}/deals
				</span>
				{line ? (
					<span
						style={{
							display: "flex",
							fontSize: 21,
							fontWeight: 600,
							color: "rgba(255,255,255,0.86)",
						}}
					>
						{line}
					</span>
				) : null}
			</div>
		</Sky>
	);
}

/** One deal, as the ticket from /deals with its tear-off stub. */
export function OgDeal({
	amount,
	amountNote = "off",
	campaign,
	ends,
	featured,
	headline,
	merchant,
	logo,
	where,
}: {
	/** The discount as shown on the stub: "40%", "S$200", "2 for 1". */
	amount: string;
	amountNote?: string;
	campaign: string;
	/** Already worded, for example "Ends 12 Dec". */
	ends?: string;
	featured?: boolean;
	headline: string;
	logo?: string;
	merchant: string;
	/** Already worded, for example "Works in Singapore and 5 more". */
	where?: string;
}) {
	const hue = hueFor(merchant);
	const notch = {
		position: "absolute",
		left: 677,
		width: 44,
		height: 44,
		borderRadius: 22,
		display: "flex",
	} as const;
	return (
		<Sky art={<div style={{ display: "flex" }} />} glowAt={50} hue={hue}>
			<BrandRow label={campaign} suffix="Deals" />
			<div style={{ display: "flex", justifyContent: "center" }}>
				<div
					style={{
						position: "relative",
						display: "flex",
						width: 1000,
						height: 316,
						borderRadius: 30,
						background: INK.paper,
						color: INK.paperInk,
						transform: "rotate(-2deg)",
						boxShadow: "0 40px 90px rgba(4,4,20,0.6)",
					}}
				>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							justifyContent: "space-between",
							width: 700,
							padding: "38px 44px 34px",
						}}
					>
						<div style={{ display: "flex", alignItems: "center", gap: 18 }}>
							<Tile
								hue={hue}
								logo={logo}
								name={merchant}
								radius={18}
								size={66}
								tone="deep"
							/>
							<span
								style={{
									...CLAMP,
									display: "flex",
									maxWidth: 380,
									fontSize: 31,
									fontWeight: 600,
									letterSpacing: "-0.02em",
									lineClamp: 1,
								}}
							>
								{merchant}
							</span>
							{featured ? (
								<span
									style={{
										display: "flex",
										padding: "6px 14px",
										borderRadius: 9999,
										background: INK.paperInk,
										color: INK.paper,
										fontSize: 17,
										fontWeight: 600,
										letterSpacing: "0.1em",
										textTransform: "uppercase",
									}}
								>
									Featured
								</span>
							) : null}
						</div>
						<div
							style={{
								...CLAMP,
								display: "flex",
								fontSize: fitTitle(
									headline,
									[
										[30, 50],
										[52, 42],
									],
									34
								),
								fontWeight: 600,
								lineHeight: 1.08,
								letterSpacing: "-0.03em",
								lineClamp: 3,
							}}
						>
							{headline}
						</div>
						<div
							style={{
								display: "flex",
								gap: 22,
								fontSize: 22,
								fontWeight: 500,
								color: oklch(0.45, 0.03, 275),
							}}
						>
							{ends ? (
								<span
									style={{
										display: "flex",
										color: INK.paperInk,
										fontWeight: 600,
									}}
								>
									{ends}
								</span>
							) : null}
							{where ? <span style={{ display: "flex" }}>{where}</span> : null}
						</div>
					</div>
					<div
						style={{
							position: "absolute",
							left: 698,
							top: 30,
							width: 0,
							height: 256,
							display: "flex",
							borderLeft: `3px dashed ${oklch(0.2, 0.03, 275, 0.22)}`,
						}}
					/>
					<div
						style={{ ...notch, top: -22, background: oklch(0.185, 0.05, 278) }}
					/>
					<div
						style={{ ...notch, bottom: -22, background: oklch(0.3, 0.1, hue) }}
					/>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							justifyContent: "center",
							width: 300,
							gap: 2,
						}}
					>
						<span
							style={{
								...NUMERAL,
								display: "flex",
								fontSize: fitTitle(
									amount,
									[
										[3, 150],
										[5, 112],
										[7, 84],
									],
									64
								),
								lineHeight: 0.9,
								color: oklch(0.52, 0.19, hue),
							}}
						>
							{amount}
						</span>
						<span
							style={{
								display: "flex",
								fontSize: 22,
								fontWeight: 600,
								letterSpacing: "0.16em",
								textTransform: "uppercase",
								color: oklch(0.45, 0.03, 275),
							}}
						>
							{amountNote}
						</span>
					</div>
				</div>
			</div>
			<FootRow />
		</Sky>
	);
}

/** The card a referral link unfurls to. It names nobody. */
export function OgReferral({ offer }: { offer?: string }) {
	return (
		<Sky art={<div style={{ display: "flex" }} />} glowAt={50} hue={72}>
			<BrandRow label="Invite a friend" />
			<div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
				<div
					style={{
						...DISPLAY,
						display: "flex",
						gap: 22,
						fontSize: 108,
						lineHeight: 0.92,
					}}
				>
					<span style={{ display: "flex" }}>Give a month,</span>
					<AccentText>get a month</AccentText>
				</div>
				<div
					style={{
						...CLAMP,
						display: "flex",
						maxWidth: 900,
						fontSize: 30,
						fontWeight: 500,
						lineHeight: 1.3,
						color: "rgba(255,255,255,0.78)",
						lineClamp: 2,
					}}
				>
					{offer ??
						"A friend sent you this link. Join Update Night Pro and you both get a month free."}
				</div>
			</div>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={150}
				src={MOONS}
				style={{ width: 1056, height: 150 }}
				width={1056}
			/>
			<FootRow />
		</Sky>
	);
}
