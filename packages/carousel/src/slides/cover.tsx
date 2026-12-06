import { linesOf, tidyList } from "../text";
import { GAP, INK, INNER, TYPE } from "../theme";
import type { CoverSlide, SlidePlace } from "../types";
import {
	DISPLAY,
	Foot,
	Frame,
	SITE_HOST,
	SITE_NAME,
	Space,
	Text,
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

/** "3 new tools and 2 stories." */
function counted(tools: number, news: number): string {
	const parts = [
		tools > 0 ? count(tools, "new tool", "new tools") : "",
		news > 0 ? count(news, "story", "stories") : "",
	].filter(Boolean);
	return parts.length > 0
		? `${parts.join(" and ")}.`
		: "The tools and stories to know today.";
}

/** The most tool names the cover's line lists. */
const MAX_NAMES = 3;
/** The lines the cover's line may take. */
const LINE_LIMIT = 2;

/** "wacrm, NGINX and Orca, plus 2 stories." */
function named(names: string[], tools: number, news: number): string {
	const shown = names.slice(0, Math.min(tools, MAX_NAMES));
	const more = tools - shown.length;
	const list =
		more > 0
			? `${shown.join(", ")} and ${count(more, "more tool", "more tools")}`
			: [shown.slice(0, -1).join(", "), shown.at(-1)]
					.filter(Boolean)
					.join(" and ");
	return news > 0
		? `${list}, plus ${count(news, "story", "stories")}.`
		: `${list}.`;
}

/**
 * What is inside, in one line: the tools by name when their names fit, else
 * how many there are.
 */
function inside(slide: CoverSlide, size: number): string {
	const tools = Math.max(0, Math.floor(slide.toolCount));
	const news = Math.max(0, Math.floor(slide.newsCount));
	const names = tidyList(slide.names, tools);
	// One name alone is not a line; a count reads better there.
	const worthNaming = tools > 0 && tools + news > 1;
	if (worthNaming && names.length >= Math.min(tools, MAX_NAMES)) {
		const line = named(names, tools, news);
		if (linesOf(line, { size }, INNER) <= LINE_LIMIT) {
			return line;
		}
	}
	return counted(tools, news);
}

/** The size of the headline in each format. */
const HEADLINE = { portrait: 132, square: 120 } as const;

/** The first slide: the date, the headline and what is inside. */
export function Cover({
	place,
	slide,
}: {
	place: SlidePlace;
	slide: CoverSlide;
}) {
	const { format } = place;
	const gap = GAP[format];
	const type = TYPE[format];
	const date = longDate(slide.date);
	return (
		<Frame place={place}>
			<Space />
			{date ? (
				<Text lines={1} size={type.text}>
					{date}
				</Text>
			) : null}
			<div
				style={{
					...DISPLAY,
					display: "flex",
					flexDirection: "column",
					flexShrink: 0,
					marginTop: gap.tight,
					fontSize: HEADLINE[format],
					letterSpacing: "-0.045em",
					lineHeight: 0.98,
				}}
			>
				<span style={{ display: "flex", color: INK.soft }}>Today on</span>
				<span style={{ display: "flex" }}>{SITE_NAME}</span>
			</div>
			<Text
				after={gap.block}
				before={gap.part}
				color={INK.text}
				lines={LINE_LIMIT}
				size={type.text}
			>
				{inside(slide, type.text)}
			</Text>
			<Foot left={SITE_HOST} place={place} right="Swipe →" />
		</Frame>
	);
}
