import { BADGE_LINK, BADGE_WORD_PAGE } from "@updatenight/ui/lib/badge-classes";
import { cn } from "@updatenight/ui/lib/utils";

/**
 * Class names of the gallery look, shared by the catalog pages, the community
 * and the signed-in pages so they all read as one site: soft frames instead of
 * bordered cards, pills for navigation, filters and actions, and the display
 * serif for headlines. The tokens themselves live in styles/gallery.css.
 */

/** A pill link or button: filters, sort tabs, pagers. */
export const PILL =
	"inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

/** A pill that is either the current choice (solid) or a quiet frame. */
export function pillClass(on: boolean, className?: string): string {
	return cn(
		PILL,
		on
			? "bg-foreground text-background"
			: "bg-frame text-foreground/70 hover:bg-frame-hover hover:text-foreground",
		className
	);
}

/** The main action of a page, as a solid pill. */
export const PRIMARY_ACTION =
	"inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

/** Any other action, as a quiet pill in the frame colour. */
export const SECONDARY_ACTION =
	"inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-frame px-4 text-[14px] text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

/** A soft frame around a group of things, in place of a bordered card. */
export const PANEL = "rounded-2xl bg-frame p-5 sm:p-6";

const PANEL_ACTION_BASE =
	"inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 font-medium text-[13.5px] outline-none transition-[background-color,opacity] focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

/**
 * An action inside a PANEL: one pill shape and size for every button of the
 * frame, in the page colour so it reads against the frame without a border.
 */
export const PANEL_ACTION = `${PANEL_ACTION_BASE} bg-background text-foreground hover:bg-background/60`;

/** The one action of a PANEL that matters most, as the same pill, solid. */
export const PANEL_ACTION_SOLID = `${PANEL_ACTION_BASE} bg-foreground text-background hover:opacity-85`;

/** A text field inside a PANEL: the site's pill field in the page colour. */
export const PANEL_FIELD = "h-10 bg-background px-4 dark:bg-background";

/** The main words of a PANEL in the display serif: a name, a plan. */
export const PANEL_HEADLINE =
	"font-display font-normal text-[30px] text-foreground leading-none tracking-[-0.01em] sm:text-[36px]";

/**
 * A wide soft frame for a member-only block under a page, such as a
 * publisher's private tools and its share tools, kept to the page width.
 */
export const MEMBER_PANEL =
	"mx-4 rounded-3xl bg-frame p-5 sm:mx-8 sm:p-8 min-[1152px]:mx-auto min-[1152px]:max-w-[1088px]";

/** Display serif headline of a member-only block. */
export const MEMBER_PANEL_TITLE =
	"font-display text-[32px] text-foreground leading-none sm:text-[40px]";

/** A soft frame that reacts to the pointer, for a card that is a link. */
export const PANEL_HOVER =
	"rounded-2xl bg-frame transition-colors duration-300 hover:bg-frame-hover";

/**
 * A list or fact sheet of ruled rows on a soft frame, as on an entry page.
 * What is drawn in the frame colour inside it, such as the round initial of a
 * person, takes the page colour, so it still shows.
 */
export const RULED = "rounded-2xl bg-frame [&_.bg-frame]:bg-background";

/** The picture inside a soft frame: a slightly lifted white card. */
export const PICTURE =
	"relative w-full overflow-hidden rounded-[10px] bg-background shadow-[0_1px_2px_rgb(0_0_0/0.06),0_14px_32px_-14px_rgb(0_0_0/0.3)] ring-1 ring-black/[0.05] dark:ring-white/[0.07]";

/** Heading of a section inside a page. */
export const SECTION_TITLE =
	"font-medium text-[15px] text-foreground tracking-[-0.01em]";

/** Small capitals above a headline, as on the spotlight and the top story. */
export const EYEBROW =
	"text-[12.5px] text-foreground/60 uppercase tracking-[0.12em]";

/** A quiet text link under a section, as "All news" on the home page. */
export const QUIET_LINK =
	"inline-flex items-center gap-1 text-[13.5px] text-foreground/60 transition-colors hover:text-foreground";

/** A small round initial for a person without a picture. */
export const AVATAR =
	"flex shrink-0 items-center justify-center rounded-full bg-frame font-medium text-foreground/60";

/** A tag or a plain fact on a page, drawn as the shared word badge. */
export const TAG = BADGE_WORD_PAGE;

/** The same when it is a link. */
export const TAG_LINK = `${BADGE_WORD_PAGE} ${BADGE_LINK}`;

/** A search box, as the pill in the header. */
export const SEARCH_FIELD =
	"h-10 rounded-full bg-frame px-4 text-[14px] outline-none transition-colors placeholder:text-foreground/60 hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring";

/** A text field on a frame or on the page. */
export const FIELD =
	"rounded-xl border border-border bg-background px-3.5 text-[14px] outline-none placeholder:text-foreground/60 focus-visible:ring-2 focus-visible:ring-ring";
