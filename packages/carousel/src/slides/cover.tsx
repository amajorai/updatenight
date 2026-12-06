import { tidyList } from "../text";
import { accentFor, INK, PAD, SIZES, WIDTH } from "../theme";
import type {
	CarouselFormat,
	CoverSlide,
	ImageData,
	SlidePlace,
} from "../types";
import { CITY_HEIGHT, Clock, Night } from "./night";
import {
	AccentText,
	clamp,
	DISPLAY,
	Eyebrow,
	Foot,
	isImageData,
	Picture,
	SITE_HOST,
	SITE_NAME,
	TOP_BAR,
	TopBar,
} from "./parts";

const DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** "2026-12-06" as "Sunday 6 December". Nothing when it is not a date. */
export function longDate(date: string): string {
	const match = DATE.exec(date);
	if (!match) {
		return "";
	}
	const day = new Date(
		Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
	);
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "long",
		timeZone: "UTC",
		weekday: "long",
	}).format(day);
}

function count(value: number, one: string, many: string): string {
	return `${value} ${value === 1 ? one : many}`;
}

/** "3 new tools and 2 stories to know today." */
function inside(tools: number, news: number): string {
	const parts = [
		tools > 0 ? count(tools, "new tool", "new tools") : "",
		news > 0 ? count(news, "story", "stories") : "",
	].filter(Boolean);
	if (parts.length === 0) {
		return "The tools and stories to know today.";
	}
	return `${parts.join(" and ")} to know today.`;
}

// Where each cover of the fan sits: its offset from the centre in card
// widths, its drop in card heights and its tilt. The first cover is drawn
// last, so it lies on top.
const FANS: Record<number, [number, number, number][]> = {
	1: [[0, 0, -3]],
	2: [
		[-0.3, 0, -6],
		[0.3, 0.1, 5],
	],
	3: [
		[0, 0.12, -2],
		[-0.48, 0, -9],
		[0.48, 0.02, 8],
	],
};

function Fan({
	bottom,
	cardWidth,
	covers,
	place,
}: {
	bottom: number;
	cardWidth: number;
	covers: ImageData[];
	place: SlidePlace;
}) {
	const { width } = SIZES[place.format];
	const cardHeight = Math.round((cardWidth * 630) / 1200);
	const spots = FANS[covers.length] ?? [];
	const order = covers.map((src, i) => ({ src, spot: spots[i] })).reverse();
	return (
		<div
			style={{
				position: "absolute",
				left: 0,
				bottom,
				width,
				height: Math.round(cardHeight * 1.2),
				display: "flex",
			}}
		>
			{order.map(({ src, spot }) => {
				const [dx, dy, tilt] = spot ?? [0, 0, 0];
				return (
					<div
						key={`${dx}:${tilt}`}
						style={{
							position: "absolute",
							left: Math.round((width - cardWidth) / 2 + dx * cardWidth),
							top: Math.round(dy * cardHeight),
							display: "flex",
							transform: `rotate(${tilt}deg)`,
						}}
					>
						<Picture
							height={cardHeight}
							radius={22}
							src={src}
							width={cardWidth}
						/>
					</div>
				);
			})}
		</div>
	);
}

/** The sizes and gaps of the slide in each format. */
const LAYOUT = {
	portrait: {
		afterEyebrow: 22,
		afterHeadline: 30,
		beforeNames: 56,
		cardWidth: 540,
		clock: 190,
		clockTop: 150,
		eyebrow: 26,
		fanLift: 70,
		foot: 30,
		headline: 136,
		name: 54,
		nameGap: 14,
		names: 5,
		offset: 132,
		subline: 40,
		swipe: "14px 30px",
	},
	square: {
		afterEyebrow: 16,
		afterHeadline: 22,
		beforeNames: 30,
		cardWidth: 410,
		clock: 140,
		clockTop: 116,
		eyebrow: 24,
		fanLift: 96,
		foot: 28,
		headline: 112,
		name: 42,
		nameGap: 8,
		names: 3,
		offset: 76,
		subline: 36,
		swipe: "12px 26px",
	},
} as const;

/** The names of what is inside, as a list: the stand-in for the covers. */
function Names({
	fill,
	format,
	names,
}: {
	fill: string;
	format: CarouselFormat;
	names: string[];
}) {
	const sizes = LAYOUT[format];
	const listed =
		names.length > sizes.names
			? [
					...names.slice(0, sizes.names - 1),
					`and ${names.length - sizes.names + 1} more`,
				]
			: names;
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap: sizes.nameGap,
				marginTop: sizes.beforeNames,
			}}
		>
			{listed.map((name) => (
				<div
					key={name}
					style={{ display: "flex", alignItems: "center", gap: 22 }}
				>
					<span
						style={{
							display: "flex",
							flexShrink: 0,
							width: 18,
							height: 18,
							borderRadius: 6,
							backgroundImage: fill,
						}}
					/>
					<span
						style={{
							...clamp(1),
							flex: 1,
							fontSize: sizes.name,
							fontWeight: 500,
							letterSpacing: "-0.03em",
							lineHeight: 1.2,
						}}
					>
						{name}
					</span>
				</div>
			))}
		</div>
	);
}

/** The first slide: the date, the headline and what is inside. */
export function Cover({
	place,
	slide,
}: {
	place: SlidePlace;
	slide: CoverSlide;
}) {
	const { format } = place;
	const sizes = LAYOUT[format];
	const accent = accentFor(place.index);
	const covers = (slide.covers ?? []).filter(isImageData).slice(0, 3);
	const names = tidyList(slide.names, 8);
	const city = CITY_HEIGHT[format];
	const pad = PAD[format];
	const top = pad + TOP_BAR[format] + sizes.offset;
	// The text block, kept clear of stars: down to the fan, or to the city
	// when the names stand in for the covers.
	const textBottom =
		covers.length > 0
			? top + sizes.headline * 2 + sizes.subline * 4.5
			: SIZES[format].height - city;
	return (
		<Night
			accent={accent}
			city
			place={place}
			quiet={[[pad - 18, top - 14, WIDTH - pad - 60, textBottom]]}
		>
			<Clock right={pad} size={sizes.clock} top={sizes.clockTop} />
			<TopBar place={place} />
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					marginTop: sizes.offset,
				}}
			>
				<Eyebrow color={accent.tone} size={sizes.eyebrow}>
					{longDate(slide.date)}
				</Eyebrow>
				<div
					style={{
						...DISPLAY,
						display: "flex",
						flexDirection: "column",
						marginTop: sizes.afterEyebrow,
						fontSize: sizes.headline,
						letterSpacing: "-0.05em",
						lineHeight: 0.98,
					}}
				>
					<span style={{ display: "flex" }}>Today on</span>
					<AccentText accent={accent}>{SITE_NAME}</AccentText>
				</div>
				<div
					style={{
						...clamp(2),
						marginTop: sizes.afterHeadline,
						maxWidth: 760,
						fontSize: sizes.subline,
						lineHeight: 1.25,
						color: INK.textSoft,
					}}
				>
					{inside(slide.toolCount, slide.newsCount)}
				</div>
				{covers.length === 0 && names.length > 0 ? (
					<Names fill={accent.fill} format={format} names={names} />
				) : null}
			</div>
			{covers.length > 0 ? (
				<Fan
					bottom={city - sizes.fanLift}
					cardWidth={sizes.cardWidth}
					covers={covers}
					place={place}
				/>
			) : null}
			<div style={{ display: "flex", flex: 1 }} />
			<Foot
				place={place}
				right={
					<span
						style={{
							display: "flex",
							alignItems: "center",
							flexShrink: 0,
							padding: sizes.swipe,
							borderRadius: 9999,
							backgroundImage: accent.fill,
							fontSize: sizes.foot,
							fontWeight: 600,
							color: INK.paperInk,
						}}
					>
						Swipe →
					</span>
				}
			>
				<span
					style={{
						display: "flex",
						fontSize: sizes.foot,
						fontWeight: 500,
						color: INK.textSoft,
					}}
				>
					{SITE_HOST}
				</span>
			</Foot>
		</Night>
	);
}
