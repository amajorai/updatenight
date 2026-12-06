import {
	fitHeading,
	fitPoints,
	fitSentences,
	shortLink,
	tidy,
	tidyList,
} from "../text";
import { accentFor, INK, innerWidth, PAD, SIZES } from "../theme";
import type { CarouselFormat, NewsSlide, SlidePlace } from "../types";
import { CITY_HEIGHT, Night } from "./night";
import {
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
	TOP_BAR,
	TopBar,
} from "./parts";

/** The sizes and gaps of the slide in each format. */
const LAYOUT = {
	portrait: {
		afterBar: 32,
		afterEyebrow: 16,
		afterPicture: 34,
		afterTitle: 28,
		beforeFoot: 20,
		body: 32,
		eyebrow: 24,
		picture: 400,
		titles: [
			[66, 3],
			[58, 3],
			[52, 4],
			[46, 4],
		] as [number, number][],
		titlesAlone: [
			[92, 4],
			[80, 4],
			[70, 5],
			[60, 5],
		] as [number, number][],
	},
	square: {
		afterBar: 24,
		afterEyebrow: 12,
		afterPicture: 26,
		afterTitle: 22,
		beforeFoot: 16,
		body: 30,
		eyebrow: 22,
		picture: 300,
		titles: [
			[56, 3],
			[50, 3],
			[46, 4],
			[42, 4],
		] as [number, number][],
		titlesAlone: [
			[76, 3],
			[66, 4],
			[58, 4],
			[50, 5],
		] as [number, number][],
	},
} as const;

const TITLE_LEADING = 1.07;
const BODY_LEADING = 1.38;
const EYEBROW_LEADING = 1.25;
const NOTE_PAD = 34;
const NOTE_LABEL = 22;
const NOTE_LABEL_GAP = 10;
const NOTE_GAP = 26;
/** Extra space above the eyebrow of a story without a picture. */
const ALONE_GAP = 24;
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

/** A paper note with dark text: why a story matters. */
function Note({
	label,
	lines,
	size,
	text,
}: {
	label: string;
	lines: number;
	size: number;
	text: string;
}) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				flexShrink: 0,
				gap: NOTE_LABEL_GAP,
				padding: NOTE_PAD,
				borderRadius: 30,
				background: INK.paper,
				boxShadow: "0 24px 60px rgba(2,3,16,0.5)",
			}}
		>
			<span
				style={{
					display: "flex",
					fontSize: NOTE_LABEL,
					fontWeight: 600,
					letterSpacing: "0.12em",
					lineHeight: EYEBROW_LEADING,
					textTransform: "uppercase",
					color: INK.paperSoft,
				}}
			>
				{label}
			</span>
			<span
				style={{
					...clamp(lines),
					fontSize: size,
					lineHeight: BODY_LEADING,
					color: INK.paperInk,
				}}
			>
				{text}
			</span>
		</div>
	);
}

/** A slide's data, cleaned, with what it does not have left empty. */
function read(slide: NewsSlide) {
	const why = tidy(slide.whyItMatters);
	return {
		details: [tidy(slide.category), shortDate(slide.postedAt)].filter(Boolean),
		image: isImageData(slide.image) ? slide.image : undefined,
		link: shortLink(slide.sourceUrl),
		noteLabel: why ? "Why it matters" : "In short",
		noteText: why || tidy(slide.summary),
		points: tidyList(slide.points, 3),
		source: tidy(slide.sourceName) || "News",
		title: tidy(slide.title) || "Untitled",
	};
}

type NewsData = ReturnType<typeof read>;

const NOTE_FRAME =
	NOTE_PAD * 2 + Math.round(NOTE_LABEL * EYEBROW_LEADING) + NOTE_LABEL_GAP;

/** What fits: the size of the title, the lines of the note, the points. */
function plan(data: NewsData, format: CarouselFormat) {
	const sizes = LAYOUT[format];
	const width = innerWidth(format);
	const heading = fitHeading(
		data.title,
		width,
		data.image ? sizes.titles : sizes.titlesAlone,
		{ tracking: -0.03, weight: 500 }
	);
	const bodyLine = Math.round(sizes.body * BODY_LEADING);
	const bodyType = { size: sizes.body };
	// Without a picture the city fills the bottom, and the text stays clear
	// of its rooftops.
	const picture = data.image
		? sizes.picture + sizes.afterPicture
		: Math.round(CITY_HEIGHT[format] * 0.55) - FOOT[format] + ALONE_GAP;
	// What is left under the title, in pixels of height.
	const used =
		PAD[format] * 2 +
		TOP_BAR[format] +
		sizes.afterBar +
		picture +
		Math.round(sizes.eyebrow * EYEBROW_LEADING) +
		sizes.afterEyebrow +
		heading.lines * Math.round(heading.size * TITLE_LEADING) +
		sizes.afterTitle +
		sizes.beforeFoot +
		FOOT[format];
	let room = SIZES[format].height - used;
	// Without a picture there is room for a paper note above the points.
	// With one, the note is only drawn when there are no points.
	const wantsNote =
		data.noteText.length > 0 && !(data.image && data.points.length > 0);
	const note = wantsNote
		? fitSentences(
				data.noteText,
				bodyType,
				width - NOTE_PAD * 2,
				Math.min(data.image ? 4 : 7, Math.floor((room - NOTE_FRAME) / bodyLine))
			)
		: { lines: 0, text: "" };
	const showNote = note.lines >= 2;
	if (showNote) {
		room -= NOTE_FRAME + note.lines * bodyLine + NOTE_GAP;
	}
	const fitted = fitPoints(
		data.points,
		bodyType,
		width - pointIndent(sizes.body),
		room,
		Math.round(sizes.body * POINT_LEADING),
		POINT_GAP
	);
	return { heading, note, points: fitted.items, showNote, width };
}

type NewsPlan = ReturnType<typeof plan>;

/** The note and the points under the title. */
function Body({
	data,
	fit,
	format,
	mark,
}: {
	data: NewsData;
	fit: NewsPlan;
	format: CarouselFormat;
	mark: string;
}) {
	const sizes = LAYOUT[format];
	return (
		<>
			{fit.showNote ? (
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						marginTop: sizes.afterTitle,
						flexShrink: 0,
					}}
				>
					<Note
						label={data.noteLabel}
						lines={fit.note.lines}
						size={sizes.body}
						text={fit.note.text}
					/>
				</div>
			) : null}
			{fit.points.length > 0 ? (
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						marginTop: fit.showNote ? NOTE_GAP : sizes.afterTitle,
						flexShrink: 0,
					}}
				>
					<Points items={fit.points} mark={mark} size={sizes.body} />
				</div>
			) : null}
		</>
	);
}

/** One news story. */
export function News({
	place,
	slide,
}: {
	place: SlidePlace;
	slide: NewsSlide;
}) {
	const { format } = place;
	const sizes = LAYOUT[format];
	const accent = accentFor(place.index);
	const data = read(slide);
	const fit = plan(data, format);
	return (
		<Night accent={accent} city={!data.image} place={place}>
			<TopBar place={place} />
			{data.image ? (
				<div
					style={{ display: "flex", marginTop: sizes.afterBar, flexShrink: 0 }}
				>
					<Picture height={sizes.picture} src={data.image} width={fit.width} />
				</div>
			) : null}
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: 14,
					marginTop: data.image
						? sizes.afterPicture
						: sizes.afterBar + ALONE_GAP,
					flexShrink: 0,
				}}
			>
				<Eyebrow color={accent.tone} size={sizes.eyebrow}>
					{data.source}
				</Eyebrow>
				{data.details.length > 0 ? (
					<Eyebrow size={sizes.eyebrow}>{data.details.join(" · ")}</Eyebrow>
				) : null}
			</div>
			<div
				style={{
					...DISPLAY,
					...clamp(fit.heading.lines),
					flexShrink: 0,
					marginTop: sizes.afterEyebrow,
					fontSize: fit.heading.size,
					letterSpacing: "-0.03em",
					lineHeight: TITLE_LEADING,
				}}
			>
				{data.title}
			</div>
			<Body data={data} fit={fit} format={format} mark={accent.tone} />
			<div style={{ display: "flex", flex: 1 }} />
			<Foot place={place}>
				{data.link ? (
					<span
						style={{
							...clamp(1),
							fontSize: format === "portrait" ? 30 : 28,
							fontWeight: 500,
						}}
					>
						{data.link}
					</span>
				) : null}
			</Foot>
		</Night>
	);
}
