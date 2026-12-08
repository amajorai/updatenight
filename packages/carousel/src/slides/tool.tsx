import { fitPicture, isImageData, sizeOf } from "../picture";
import {
	fitHeading,
	fitPoints,
	fitSentences,
	shortLink,
	shownLines,
	tidy,
	tidyList,
} from "../text";
import { GAP, INK, INNER, MARGIN, SIZES, TYPE } from "../theme";
import type { CarouselFormat, SlidePlace, ToolSlide } from "../types";
import {
	BAR,
	clamp,
	DISPLAY,
	DISPLAY_TYPE,
	Foot,
	Frame,
	LOGO_TILE,
	LogoTile,
	Picture,
	POINT_GAP,
	POINT_OFFSET,
	Points,
	Space,
	TEXT_LEADING,
	Text,
} from "./parts";

/**
 * The height a picture keeps before the points give way to it: that of a
 * usual cover (1200x630) at the full width. A picture is never cropped: it
 * is as wide as the text, or smaller in its own shape when it is too tall.
 */
const KEPT = Math.round(INNER * (630 / 1200));

/** The sizes a name may take under a cover, each with its lines. */
const NAMES: Record<CarouselFormat, [number, number][]> = {
	portrait: [
		[96, 1],
		[84, 1],
		[72, 1],
		[72, 2],
		[60, 2],
	],
	square: [
		[80, 1],
		[68, 1],
		[60, 1],
		[60, 2],
		[52, 2],
	],
};

/**
 * The safety net. A tool should always come with a picture, and the pipeline
 * leaves out one that has none. If one arrives anyway, its name is the
 * slide, so it is larger.
 */
const NAMES_ALONE: Record<CarouselFormat, [number, number][]> = {
	portrait: [
		[136, 1],
		[116, 1],
		[96, 1],
		[96, 2],
		[80, 2],
		[68, 3],
		[56, 3],
	],
	square: [
		[116, 1],
		[100, 1],
		[84, 1],
		[84, 2],
		[68, 2],
		[56, 3],
	],
};

const NAME_LEADING = 1.04;
/** The lines the one line under the name may take. */
const LINE_LIMIT = { portrait: 3, square: 2 } as const;

/** A slide's data, cleaned, with what it does not have left empty. */
function read(slide: ToolSlide) {
	return {
		cover: isImageData(slide.cover) ? slide.cover : undefined,
		description: tidy(slide.description),
		link: shortLink(slide.link),
		logo: isImageData(slide.logo) ? slide.logo : undefined,
		name: tidy(slide.name) || "Untitled",
		points: tidyList(slide.points, 3),
		tagline: tidy(slide.tagline),
	};
}

type ToolData = ReturnType<typeof read>;

/** The one line under the name: the tagline, else whole sentences of the
 * description. */
function lineOf(data: ToolData, format: CarouselFormat) {
	const type = { size: TYPE[format].text };
	if (data.tagline) {
		return {
			lines: shownLines(data.tagline, type, INNER, LINE_LIMIT[format]),
			text: data.tagline,
		};
	}
	return data.description
		? fitSentences(data.description, type, INNER, LINE_LIMIT[format])
		: { lines: 0, text: "" };
}

/** The picture's own height at its widest: the cover, else the logo's tile. */
function tallest(data: ToolData, format: CarouselFormat): number {
	if (data.cover) {
		return fitPicture(sizeOf(data.cover), INNER, Number.POSITIVE_INFINITY)
			.height;
	}
	return data.logo ? LOGO_TILE[format] : 0;
}

/**
 * What fits. The name and the line under it come first. The picture then
 * takes the room they leave, up to its own height, and the points what is
 * left after a picture of a cover's height.
 */
function plan(data: ToolData, format: CarouselFormat) {
	const gap = GAP[format];
	const size = TYPE[format].text;
	const row = Math.round(size * TEXT_LEADING);
	const natural = tallest(data, format);
	const heading = fitHeading(
		data.name,
		INNER,
		natural > 0 ? NAMES[format] : NAMES_ALONE[format],
		DISPLAY_TYPE
	);
	const line = lineOf(data, format);
	// What is left for the picture and the points, in pixels of height.
	const room =
		SIZES[format].height -
		MARGIN * 2 -
		BAR * 2 -
		gap.block * 2 -
		(natural > 0 ? gap.part : 0) -
		heading.lines * Math.round(heading.size * NAME_LEADING) -
		(line.lines > 0 ? gap.tight + line.lines * row : 0);
	const points = fitPoints(
		data.points,
		{ size },
		INNER - POINT_OFFSET,
		room - Math.min(natural, KEPT) - gap.part,
		row,
		POINT_GAP
	);
	const taken = points.items.length > 0 ? points.height + gap.part : 0;
	return {
		heading,
		line,
		picture: fitPicture(sizeOf(data.cover), INNER, room - taken),
		points: points.items,
	};
}

/** A tool: its picture, its name, one line, up to three points, its link. */
export function Tool({
	place,
	slide,
}: {
	place: SlidePlace;
	slide: ToolSlide;
}) {
	const { format } = place;
	const gap = GAP[format];
	const size = TYPE[format].text;
	const data = read(slide);
	const fit = plan(data, format);
	return (
		<Frame place={place}>
			{/* Everything stands on the bottom margin: the cover, then the words
			    under it, then the link. The empty space is above them. */}
			<Space />
			{data.cover ? (
				<div
					style={{
						display: "flex",
						flexShrink: 0,
						marginTop: gap.part,
						marginBottom: gap.block,
					}}
				>
					<Picture
						height={fit.picture.height}
						src={data.cover}
						width={fit.picture.width}
					/>
				</div>
			) : null}
			{!data.cover && data.logo ? (
				<div
					style={{
						display: "flex",
						flexShrink: 0,
						marginTop: gap.part,
						marginBottom: gap.block,
					}}
				>
					<LogoTile side={LOGO_TILE[format]} src={data.logo} />
				</div>
			) : null}
			<div
				style={{
					...DISPLAY,
					...clamp(fit.heading.lines),
					flexShrink: 0,
					fontSize: fit.heading.size,
					lineHeight: NAME_LEADING,
				}}
			>
				{data.name}
			</div>
			{fit.line.lines > 0 ? (
				<Text
					before={gap.tight}
					color={INK.text}
					lines={fit.line.lines}
					size={size}
				>
					{fit.line.text}
				</Text>
			) : null}
			{fit.points.length > 0 ? (
				<Points before={gap.part} items={fit.points} size={size} />
			) : null}
			<div style={{ display: "flex", flexShrink: 0, height: gap.block }} />
			<Foot left={data.link} place={place} />
		</Frame>
	);
}
