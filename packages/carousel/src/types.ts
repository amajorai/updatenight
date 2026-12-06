// The data a carousel is drawn from. The pipeline maps Update Night's API
// to these shapes and passes raw strings: every slide fits, clamps and
// cleans its own text. Leave a field out when the data does not have it;
// each slide has a fallback for a missing picture, logo or list.
//
// The slides are black and white and show little: a picture, a title, one
// line, a few points and a link. A field marked "not drawn" is accepted, so
// a caller need not change, and is left off the slide.

/** 1080x1350 for Instagram and LinkedIn, 1080x1080 for X. */
export type CarouselFormat = "portrait" | "square";

/**
 * A picture ready to draw: a `data:image/...` URL from `loadImage`. A slide
 * ignores any other string, so a render never reads the network.
 */
export type ImageData = string;

/** The first slide: the date and what is inside. */
export interface CoverSlide {
	/** Not drawn: the cover slide is type only. */
	covers?: ImageData[];
	/** The day of the carousel, as `YYYY-MM-DD`. */
	date: string;
	/**
	 * The names of the tools and stories inside, in slide order. The first
	 * three tools are named in the line under the headline.
	 */
	names?: string[];
	newsCount: number;
	toolCount: number;
	type: "cover";
}

/** A tool, agent skill, MCP server, component library or component. */
export interface ToolSlide {
	/** Not drawn. */
	categories?: string[];
	/** The entry's cover (`ogImage`). Without it the name stands alone. */
	cover?: ImageData;
	/** The one line under the name when there is no tagline. */
	description?: string;
	/** Not drawn. */
	facts?: string[];
	/** Not drawn. The entry's `kind`. */
	kind: string;
	/** The page to send people to: the homepage, else the repository. */
	link?: string;
	/** The maker's logo (`brand.logo`), shown when there is no cover. */
	logo?: ImageData;
	/** Not drawn. */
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
	/** Not drawn. */
	category?: string;
	image?: ImageData;
	/** The first one is the line under the title when nothing else is given. */
	points?: string[];
	/** When the story was posted, as an ISO date or date and time. */
	postedAt?: string;
	/** The outlet, such as "The Decoder". */
	sourceName?: string;
	sourceUrl?: string;
	/** The line under the title when there is no `whyItMatters`. */
	summary?: string;
	title: string;
	type: "news";
	/** The one line under the title, best one short sentence. */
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
