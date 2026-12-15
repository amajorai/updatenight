import { hasPicture, isImageData } from "./picture";
import {
	type EndSlide,
	MAX_SLIDES,
	type NewsSlide,
	type Slide,
	type ToolSlide,
} from "./types";

export interface PickOptions {
	/** The last slide. The plain end slide when left out. */
	end?: EndSlide;
	/** At most this many stories. 2 when left out. */
	stories?: number;
	/** At most this many tools. 5 when left out. */
	tools?: number;
}

const TOOLS = 5;
const STORIES = 2;

/**
 * The items that have a picture, best first: those with a picture of their
 * own (a cover, a story's picture) before those with only a logo, each
 * group in the order given.
 */
function pictured<T extends NewsSlide | ToolSlide>(
	items: readonly T[],
	ownPicture: (item: T) => boolean
): T[] {
	const usable = items.filter(hasPicture);
	return [
		...usable.filter(ownPicture),
		...usable.filter((item) => !ownPicture(item)),
	];
}

/**
 * The slides of a day's carousel, in order: the tools, then the stories,
 * then the end slide. Give the candidates best first, each with its pictures
 * loaded (see `loadImage`).
 *
 * - There is no cover or intro slide: the first tool leads, or the first
 *   story on a day without a tool.
 * - Every slide has a picture: a tool or story without one is left out and
 *   the next one takes its place (see `hasPicture`). One with a picture of
 *   its own comes before one with only its maker's or outlet's logo. The
 *   end slide has the Update Night mark.
 * - A carousel has at most `MAX_SLIDES` slides; when the tools and stories
 *   do not all fit, tools give way, so the stories keep their places.
 *
 * Nothing when no tool and no story has a picture: such a day gets no
 * carousel, rather than one of the end slide alone.
 */
export function pickSlides(
	tools: readonly ToolSlide[],
	stories: readonly NewsSlide[],
	options: PickOptions = {}
): Slide[] {
	const room = MAX_SLIDES - 1;
	const news = pictured(
		stories.filter((item) => item.type === "news"),
		(item) => isImageData(item.image)
	).slice(0, Math.min(options.stories ?? STORIES, room));
	const lead = pictured(
		tools.filter((item) => item.type === "tool"),
		(item) => isImageData(item.cover)
	).slice(0, Math.min(options.tools ?? TOOLS, room - news.length));
	if (lead.length + news.length === 0) {
		return [];
	}
	return [...lead, ...news, options.end ?? { type: "end" }];
}
