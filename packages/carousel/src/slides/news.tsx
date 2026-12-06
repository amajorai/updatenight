import { isImageData } from "../picture";
import { fitHeading, fitSentences, shortLink, tidy, tidyList } from "../text";
import { GAP, INK, INNER, MARGIN, SIZES, TYPE } from "../theme";
import type { CarouselFormat, NewsSlide, SlidePlace } from "../types";
import {
	BAR,
	clamp,
	DISPLAY,
	DISPLAY_TYPE,
	Foot,
	Frame,
	Picture,
	Space,
	TEXT_LEADING,
	Text,
} from "./parts";

/** The height of the story's picture. */
const PICTURE = { portrait: Math.round(INNER * (630 / 1200)), square: 340 };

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
		source: [tidy(slide.sourceName), shortDate(slide.postedAt)]
			.filter(Boolean)
			.join(" · "),
		title: tidy(slide.title) || "Untitled",
	};
}

type NewsData = ReturnType<typeof read>;

/** What fits: the size of the title and the lines of the one line. */
function plan(data: NewsData, format: CarouselFormat) {
	const gap = GAP[format];
	const type = TYPE[format];
	const row = Math.round(type.text * TEXT_LEADING);
	const heading = fitHeading(
		data.title,
		INNER,
		data.image ? TITLES[format] : TITLES_ALONE[format],
		DISPLAY_TYPE
	);
	// What is left under the title, in pixels of height.
	const used =
		MARGIN * 2 +
		BAR * 2 +
		gap.block * 2 +
		(data.image ? PICTURE[format] + gap.block : 0) +
		(data.source ? Math.round(type.small * SOURCE_LEADING) + gap.tight : 0) +
		heading.lines * Math.round(heading.size * TITLE_LEADING) +
		gap.part;
	const room = Math.floor((SIZES[format].height - used) / row);
	const line =
		data.line && room > 0
			? fitSentences(
					data.line,
					{ size: type.text },
					INNER,
					Math.min(LINE_LIMIT[format], room)
				)
			: { lines: 0, text: "" };
	return { heading, line };
}

/** One story: its picture, its source, its title, one line, its link. */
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
						marginTop: gap.block,
						marginBottom: gap.block,
					}}
				>
					<Picture height={PICTURE[format]} src={data.image} width={INNER} />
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
