import { fitPicture, isImageData, sizeOf } from "../picture";
import {
	fitHeading,
	fitSentences,
	linesOf,
	shortLink,
	tidy,
	tidyList,
} from "../text";
import { GAP, INK, INNER, MARGIN, SIZES, TYPE } from "../theme";
import type { CarouselFormat, NewsSlide, SlidePlace } from "../types";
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
	Space,
	TEXT_LEADING,
	Text,
} from "./parts";

/**
 * The height a picture keeps before the line under the title gives way to
 * it: that of a usual cover (1200x630) at the full width. A picture is never
 * cropped: it is as wide as the text, or smaller in its own shape when it is
 * too tall for the room the words leave.
 */
const KEPT = Math.round(INNER * (630 / 1200));

/** The sizes a title may take under a picture, each with its lines. */
const TITLES: Record<CarouselFormat, [number, number][]> = {
	portrait: [
		[64, 3],
		[56, 3],
		[50, 4],
		[44, 4],
	],
	square: [
		[54, 3],
		[48, 3],
		[44, 4],
		[40, 4],
	],
};

/**
 * The safety net. A story should always come with its picture, and the
 * pipeline leaves out one that has none. If one arrives anyway, its title is
 * the slide, so it is larger.
 */
const TITLES_ALONE: Record<CarouselFormat, [number, number][]> = {
	portrait: [
		[96, 4],
		[84, 4],
		[72, 5],
		[60, 5],
	],
	square: [
		[80, 3],
		[68, 4],
		[60, 4],
		[52, 5],
	],
};

const TITLE_LEADING = 1.08;
const SOURCE_LEADING = 1.3;
/** The lines the one line under the title may take, so that a sentence of a
 * usual length is shown whole. */
const LINE_LIMIT = { portrait: 4, square: 3 } as const;
const DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** "2026-12-06T09:57:43Z" as "6 Dec". Nothing when it is not a date. */
function shortDate(date: string | undefined): string {
	const match = DATE.exec(date ?? "");
	if (!match) {
		return "";
	}
	const day = new Date(
		Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
	);
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	}).format(day);
}

/** A slide's data, cleaned, with what it does not have left empty. */
function read(slide: NewsSlide) {
	return {
		image: isImageData(slide.image) ? slide.image : undefined,
		// The one line: why it matters, else the summary, else the first point.
		line:
			tidy(slide.whyItMatters) ||
			tidy(slide.summary) ||
			(tidyList(slide.points, 1)[0] ?? ""),
		link: shortLink(slide.sourceUrl),
		// The outlet's logo: the picture when the story has none of its own.
		logo: isImageData(slide.logo) ? slide.logo : undefined,
		source: [tidy(slide.sourceName), shortDate(slide.postedAt)]
			.filter(Boolean)
			.join(" · "),
		title: tidy(slide.title) || "Untitled",
	};
}

type NewsData = ReturnType<typeof read>;

/**
 * What fits. The source and the title come first, then the line under the
 * title, as long as the picture keeps a cover's height and the line shows
 * whole sentences: a line cut short is left out. The picture takes the room
 * that is left, up to its own height.
 */
function plan(data: NewsData, format: CarouselFormat) {
	const gap = GAP[format];
	const type = TYPE[format];
	const row = Math.round(type.text * TEXT_LEADING);
	const size = data.image ? sizeOf(data.image) : undefined;
	let natural = 0;
	if (data.image) {
		natural = fitPicture(size, INNER, Number.POSITIVE_INFINITY).height;
	} else if (data.logo) {
		natural = LOGO_TILE[format];
	}
	const heading = fitHeading(
		data.title,
		INNER,
		natural > 0 ? TITLES[format] : TITLES_ALONE[format],
		DISPLAY_TYPE
	);
	// What is left for the picture and the line, in pixels of height.
	const room =
		SIZES[format].height -
		MARGIN * 2 -
		BAR * 2 -
		gap.block * 2 -
		(natural > 0 ? gap.part : 0) -
		(data.source ? Math.round(type.small * SOURCE_LEADING) + gap.tight : 0) -
		heading.lines * Math.round(heading.size * TITLE_LEADING);
	const rows = Math.min(
		LINE_LIMIT[format],
		Math.floor((room - Math.min(natural, KEPT) - gap.part) / row)
	);
	const fitted =
		data.line && rows > 0
			? fitSentences(data.line, { size: type.text }, INNER, rows)
			: { lines: 0, text: "" };
	const whole = linesOf(fitted.text, { size: type.text }, INNER) <= rows;
	const line = whole ? fitted : { lines: 0, text: "" };
	const taken = line.lines > 0 ? gap.part + line.lines * row : 0;
	return { heading, line, picture: fitPicture(size, INNER, room - taken) };
}

/**
 * One story: its picture (else its outlet's logo), its source, its title,
 * one line, its link.
 */
export function News({
	place,
	slide,
}: {
	place: SlidePlace;
	slide: NewsSlide;
}) {
	const { format } = place;
	const gap = GAP[format];
	const type = TYPE[format];
	const data = read(slide);
	const fit = plan(data, format);
	return (
		<Frame place={place}>
			{/* Everything stands on the bottom margin: the picture, then the words
			    under it, then the link. The empty space is above them. */}
			<Space />
			{data.image ? (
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
						src={data.image}
						width={fit.picture.width}
					/>
				</div>
			) : null}
			{!data.image && data.logo ? (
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
			{data.source ? (
				<div
					style={{
						...clamp(1),
						flexShrink: 0,
						marginBottom: gap.tight,
						fontSize: type.small,
						lineHeight: SOURCE_LEADING,
						color: INK.soft,
					}}
				>
					{data.source}
				</div>
			) : null}
			<div
				style={{
					...DISPLAY,
					...clamp(fit.heading.lines),
					flexShrink: 0,
					fontSize: fit.heading.size,
					letterSpacing: "-0.035em",
					lineHeight: TITLE_LEADING,
				}}
			>
				{data.title}
			</div>
			{fit.line.lines > 0 ? (
				<Text before={gap.part} lines={fit.line.lines} size={type.text}>
					{fit.line.text}
				</Text>
			) : null}
			<div style={{ display: "flex", flexShrink: 0, height: gap.block }} />
			<Foot left={data.link} place={place} />
		</Frame>
	);
}
