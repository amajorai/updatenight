// The data a carousel is drawn from. The pipeline maps Update Night's API
// to these shapes and passes raw strings: every slide fits, clamps and
// cleans its own text. Leave a field out when the data does not have it;
// each slide has a fallback for a missing picture, logo or list.

/** 1080x1350 for Instagram and LinkedIn, 1080x1080 for X. */
export type CarouselFormat = "portrait" | "square";

/**
 * A picture ready to draw: a `data:image/...` URL from `loadImage`. A slide
 * ignores any other string, so a render never reads the network.
 */
export type ImageData = string;

/** The first slide: the date and what is inside. */
export interface CoverSlide {
	/** Up to three tool covers, fanned out as the picture of the slide. */
	covers?: ImageData[];
	/** The day of the carousel, as `YYYY-MM-DD`. */
	date: string;
	/** The names of the tools and stories inside, in slide order. */
	names?: string[];
	newsCount: number;
	toolCount: number;
	type: "cover";
}

/** A tool, agent skill, MCP server, component library or component. */
export interface ToolSlide {
	/** Up to two, such as "Productivity". */
	categories?: string[];
	/** The entry's cover (`ogImage`). Without it the slide draws a poster. */
	cover?: ImageData;
	/** A longer text, shown when there are no points. */
	description?: string;
	/** Short real facts, such as "3.4k stars" or "Open source". Up to three. */
	facts?: string[];
	/** The entry's `kind`: tool, skill, mcp, component-library, component. */
	kind: string;
	/** The page to send people to: the homepage, else the repository. */
	link?: string;
	/** The maker's logo (`brand.logo`). */
	logo?: ImageData;
	/** The maker's name (`brand.name`). */
	maker?: string;
	name: string;
	/** Two or three key points, best under 70 characters each. */
	points?: string[];
	/** One line on what it does. */
	tagline?: string;
	type: "tool";
}

/** One news story. */
export interface NewsSlide {
	/** Such as "research" or "launch". */
	category?: string;
	image?: ImageData;
	/** Key points (`keyTakeaways`), best under 70 characters each. */
	points?: string[];
	/** When the story was posted, as an ISO date or date and time. */
	postedAt?: string;
	/** The outlet, such as "The Decoder". */
	sourceName?: string;
	sourceUrl?: string;
	/** Shown when there are no points and no `whyItMatters`. */
	summary?: string;
	title: string;
	type: "news";
	/** Shown under "Why it matters" when there are no points. */
	whyItMatters?: string;
}

/** The last slide: where to read more and a follow line. */
export interface EndSlide {
	/** Replaces "Follow for a new update every day." */
	followLine?: string;
	/** An account name such as "@updatenight", once one exists. */
	handle?: string;
	type: "end";
	/** The address to show. Defaults to updatenight.com. */
	url?: string;
}

export type Slide = CoverSlide | EndSlide | NewsSlide | ToolSlide;

/** Where a slide sits in its carousel. */
export interface SlidePlace {
	format: CarouselFormat;
	/** 0 for the first slide. */
	index: number;
	total: number;
}

/** A carousel has at most this many slides; the numbering is drawn for it. */
export const MAX_SLIDES = 8;
