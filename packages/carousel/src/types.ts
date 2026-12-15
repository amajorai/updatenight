// The data a carousel is drawn from. The pipeline maps Update Night's API
// to these shapes and passes raw strings: every slide fits, clamps and
// cleans its own text. Leave a field out when the data does not have it.
//
// Every slide shows a picture. A tool shows the picture its card on the
// site shows, else its maker's logo; a story its own picture, else its
// outlet's logo; the end slide the Update Night mark. `pickSlides` leaves
// out a tool or story with no picture at all (see `hasPicture`). A slide
// without a picture still draws, as a safety net, with words only.
// A picture is drawn whole, in its own shape: as wide as the text, or
// smaller when it is too tall for the room the words leave. It is never
// cropped, and nothing but the black ground is around it.
//
// The slides are black and white, pictures included (they are drawn in
// greys), and show little: a picture, a title, one line, a few points and
// a link. A field marked "not drawn" is accepted, so a caller need not
// change, and is left off the slide. Everything stands on the bottom margin.
//
// There is no cover slide: a carousel opens on its first tool or story, so
// every post has a face of its own. The first slide also shows the day (see
// `SlidePlace.date`) and says to swipe.

/** 1080x1350 for Instagram and LinkedIn, 1080x1080 for X. */
export type CarouselFormat = "portrait" | "square";

/**
 * A picture ready to draw: a `data:image/...` URL from `loadImage`. A slide
 * ignores any other string, so a render never reads the network.
 */
export type ImageData = string;

/** A tool, agent skill, MCP server, component library or component. */
export interface ToolSlide {
	/** Not drawn. */
	categories?: string[];
	/**
	 * The picture the site shows for the entry: its `ogImage`, else its
	 * first screenshot. Without it the logo is the picture.
	 */
	cover?: ImageData;
	/** The one line under the name when there is no tagline. */
	description?: string;
	/** Not drawn. */
	facts?: string[];
	/** Not drawn. The entry's `kind`. */
	kind: string;
	/** The page to send people to: the homepage, else the repository. */
	link?: string;
	/** The maker's logo (`brand.logo`): the picture when there is no cover. */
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
	/** The article's picture. */
	image?: ImageData;
	/** The outlet's logo (`outlet.logo`): the picture when there is no `image`. */
	logo?: ImageData;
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

/** The last slide: the Update Night mark, where to read more and a follow line. */
export interface EndSlide {
	/** Replaces "Follow for a new update every day." */
	followLine?: string;
	/** An account name such as "@updatenight", once one exists. */
	handle?: string;
	type: "end";
	/** The address to show. Defaults to app.updatenight.com. */
	url?: string;
}

export type Slide = EndSlide | NewsSlide | ToolSlide;

/** Where a slide sits in its carousel. */
export interface SlidePlace {
	/**
	 * The day of the carousel, as `YYYY-MM-DD`. The first slide shows it
	 * beside the site's name, so a slide seen alone says what it is.
	 */
	date?: string;
	format: CarouselFormat;
	/** 0 for the first slide. */
	index: number;
	total: number;
}

/** A carousel has at most this many slides; the numbering is drawn for it. */
export const MAX_SLIDES = 8;
