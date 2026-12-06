import {
	fitHeading,
	fitPoints,
	fitSentences,
	shortLink,
	shownLines,
	tidy,
	tidyList,
} from "../text";
import { accentFor, hueFor, INK, innerWidth, PAD, SIZES } from "../theme";
import type { CarouselFormat, SlidePlace, ToolSlide } from "../types";
import { Night } from "./night";
import {
	Chip,
	clamp,
	DISPLAY,
	Eyebrow,
	FOOT,
	Foot,
	isImageData,
	Picture,
	POINT_GAP,
	POINT_LEADING,
	Points,
	pointIndent,
	Tile,
	TOP_BAR,
	TopBar,
} from "./parts";
import { Poster, RAIL_GAP, RAIL_WIDTH, Rail } from "./tool-parts";

const KIND_LABELS: Record<string, string> = {
	tool: "Tool",
	skill: "Agent skill",
	mcp: "MCP server",
	"component-library": "Component library",
	component: "Component",
};

/** The sizes and gaps of the slide in each format. */
const LAYOUT = {
	portrait: {
		afterBar: 32,
		afterCover: 36,
		afterEyebrow: 14,
		afterName: 18,
		afterTagline: 26,
		beforeFoot: 20,
		body: 32,
		eyebrow: 24,
		names: [
			[108, 1],
			[92, 1],
			[76, 1],
			[76, 2],
			[64, 2],
		] as [number, number][],
		tagline: 38,
		taglineLines: 3,
	},
	square: {
		afterBar: 24,
		afterCover: 26,
		afterEyebrow: 10,
		afterName: 12,
		afterTagline: 20,
		beforeFoot: 16,
		body: 30,
		eyebrow: 22,
		names: [
			[84, 1],
			[72, 1],
			[60, 1],
			[60, 2],
			[52, 2],
		] as [number, number][],
		tagline: 34,
		taglineLines: 2,
	},
} as const;

const NAME_LEADING = 1.04;
const TAGLINE_LEADING = 1.28;
const BODY_LEADING = 1.4;
const EYEBROW_LEADING = 1.25;
const COVER_RATIO = 630 / 1200;

/** A slide's data, cleaned, with what it does not have left empty. */
function read(slide: ToolSlide) {
	const name = tidy(slide.name) || "Untitled";
	return {
		categories: tidyList(slide.categories, 2),
		cover: isImageData(slide.cover) ? slide.cover : undefined,
		description: tidy(slide.description),
		facts: tidyList(slide.facts, 3),
		hue: hueFor(name),
		kind: KIND_LABELS[slide.kind] ?? "Tool",
		link: shortLink(slide.link),
		logo: isImageData(slide.logo) ? slide.logo : undefined,
		maker: tidy(slide.maker),
		name,
		points: tidyList(slide.points, 3),
		tagline: tidy(slide.tagline),
	};
}

type ToolData = ReturnType<typeof read>;

/** What fits: the sizes of the picture and name, and the lines of text. */
function plan(data: ToolData, format: CarouselFormat) {
	const sizes = LAYOUT[format];
	const width = innerWidth(format);
	const rail = format === "square" && data.cover !== undefined;
	const beside = width - RAIL_WIDTH - RAIL_GAP;
	const coverWidth = rail ? beside : width;
	const coverHeight = Math.round(
		(format === "square" ? beside : width) * COVER_RATIO
	);
	const heading = fitHeading(data.name, width, sizes.names, {
		tracking: -0.04,
		weight: 500,
	});
	const taglineLines = data.tagline
		? shownLines(
				data.tagline,
				{ size: sizes.tagline },
				width,
				sizes.taglineLines
			)
		: 0;
	const taglineHeight =
		taglineLines > 0
			? sizes.afterName +
				taglineLines * Math.round(sizes.tagline * TAGLINE_LEADING)
			: 0;
	// What is left for the points or the description, in pixels of height.
	const used =
		PAD[format] * 2 +
		TOP_BAR[format] +
		sizes.afterBar +
		coverHeight +
		sizes.afterCover +
		Math.round(sizes.eyebrow * EYEBROW_LEADING) +
		sizes.afterEyebrow +
		heading.lines * Math.round(heading.size * NAME_LEADING) +
		taglineHeight +
		sizes.afterTagline +
		sizes.beforeFoot +
		FOOT[format];
	const room = SIZES[format].height - used;
	const bodyType = { size: sizes.body };
	const fitted = fitPoints(
		data.points,
		bodyType,
		width - pointIndent(sizes.body),
		room,
		Math.round(sizes.body * POINT_LEADING),
		POINT_GAP
	);
	const bodyLine = Math.round(sizes.body * BODY_LEADING);
	const about =
		fitted.items.length === 0 && data.description
			? fitSentences(
					data.description,
					bodyType,
					width,
					Math.min(5, Math.floor(room / bodyLine))
				)
			: { lines: 0, text: "" };
	return {
		about,
		coverHeight,
		coverWidth,
		heading,
		points: fitted.items,
		rail,
		taglineLines,
	};
}

type ToolPlan = ReturnType<typeof plan>;

/** The cover or the poster, with the rail beside it on a square. */
function Top({ data, fit }: { data: ToolData; fit: ToolPlan }) {
	return (
		<>
			{data.cover ? (
				<Picture
					height={fit.coverHeight}
					src={data.cover}
					width={fit.coverWidth}
				/>
			) : (
				<Poster
					height={fit.coverHeight}
					hue={data.hue}
					logo={data.logo}
					name={data.name}
					width={fit.coverWidth}
				/>
			)}
			{fit.rail ? (
				<Rail
					facts={data.facts}
					height={fit.coverHeight}
					hue={data.hue}
					logo={data.logo}
					name={data.maker || data.name}
				/>
			) : null}
		</>
	);
}

/** The points, or the description when there are none. */
function About({
	fit,
	format,
	mark,
}: {
	fit: ToolPlan;
	format: CarouselFormat;
	mark: string;
}) {
	const sizes = LAYOUT[format];
	if (fit.points.length > 0) {
		return (
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					marginTop: sizes.afterTagline,
					flexShrink: 0,
				}}
			>
				<Points items={fit.points} mark={mark} size={sizes.body} />
			</div>
		);
	}
	if (fit.about.lines < 2) {
		return null;
	}
	return (
		<div
			style={{
				...clamp(fit.about.lines),
				flexShrink: 0,
				marginTop: sizes.afterTagline,
				fontSize: sizes.body,
				lineHeight: BODY_LEADING,
				color: INK.textSoft,
			}}
		>
			{fit.about.text}
		</div>
	);
}

/** The link and the maker on the left, the facts on the right. */
function Source({
	data,
	fit,
	place,
}: {
	data: ToolData;
	fit: ToolPlan;
	place: SlidePlace;
}) {
	const facts = fit.rail ? [] : data.facts.slice(0, 2);
	const tile = data.cover && !fit.rail && data.logo;
	return (
		<Foot
			place={place}
			right={
				facts.length > 0 ? (
					<div style={{ display: "flex", flexShrink: 0, gap: 10 }}>
						{facts.map((fact) => (
							<Chip key={fact}>{fact}</Chip>
						))}
					</div>
				) : undefined
			}
		>
			{tile ? (
				<Tile
					hue={data.hue}
					logo={data.logo}
					name={data.maker || data.name}
					size={FOOT[place.format]}
				/>
			) : null}
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					flexShrink: 1,
					minWidth: 0,
				}}
			>
				{data.link ? (
					<span
						style={{
							...clamp(1),
							fontSize: place.format === "portrait" ? 30 : 28,
							fontWeight: 500,
							lineHeight: 1.2,
						}}
					>
						{data.link}
					</span>
				) : null}
				{data.maker ? (
					<span
						style={{
							...clamp(1),
							fontSize: 24,
							lineHeight: 1.3,
							color: INK.textQuiet,
						}}
					>
						by {data.maker}
					</span>
				) : null}
			</div>
		</Foot>
	);
}

/** A tool, agent skill, MCP server, component library or component. */
export function Tool({
	place,
	slide,
}: {
	place: SlidePlace;
	slide: ToolSlide;
}) {
	const { format } = place;
	const sizes = LAYOUT[format];
	const accent = accentFor(place.index);
	const data = read(slide);
	const fit = plan(data, format);
	return (
		<Night accent={accent} place={place}>
			<TopBar place={place} />
			<div
				style={{
					display: "flex",
					gap: RAIL_GAP,
					marginTop: sizes.afterBar,
					flexShrink: 0,
				}}
			>
				<Top data={data} fit={fit} />
			</div>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: 14,
					marginTop: sizes.afterCover,
					flexShrink: 0,
				}}
			>
				<Eyebrow color={accent.tone} size={sizes.eyebrow}>
					{data.kind}
				</Eyebrow>
				{data.categories.length > 0 ? (
					<Eyebrow size={sizes.eyebrow}>{data.categories.join(", ")}</Eyebrow>
				) : null}
			</div>
			<div
				style={{
					...DISPLAY,
					...clamp(fit.heading.lines),
					flexShrink: 0,
					marginTop: sizes.afterEyebrow,
					fontSize: fit.heading.size,
					lineHeight: NAME_LEADING,
				}}
			>
				{data.name}
			</div>
			{fit.taglineLines > 0 ? (
				<div
					style={{
						...clamp(fit.taglineLines),
						flexShrink: 0,
						marginTop: sizes.afterName,
						fontSize: sizes.tagline,
						lineHeight: TAGLINE_LEADING,
						color: INK.text,
					}}
				>
					{data.tagline}
				</div>
			) : null}
			<About fit={fit} format={format} mark={accent.tone} />
			<div style={{ display: "flex", flex: 1 }} />
			<Source data={data} fit={fit} place={place} />
		</Night>
	);
}
