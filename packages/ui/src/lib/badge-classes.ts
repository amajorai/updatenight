/**
 * The classes of every badge on the site. `Badge` draws with them, and a link
 * or a button that must look like a badge takes them from here.
 *
 * A badge has one of two looks: a small coloured tile with a white icon and a
 * word beside it, for what a thing is or how it stands, or a word alone on a
 * soft fill, for a tag or a plain fact.
 */

export type BadgeTone =
	| "amber"
	| "blue"
	| "cyan"
	| "green"
	| "indigo"
	| "ink"
	| "lime"
	| "neutral"
	| "orange"
	| "pink"
	| "red"
	| "violet";

/** How a thing stands, the same five on every page. */
export type BadgeState = "bad" | "busy" | "good" | "off" | "waiting";

/** The tile of each tone. The white icon keeps 3:1 or better in both themes. */
export const BADGE_TILE: Record<BadgeTone, string> = {
	amber: "bg-[oklch(0.58_0.12_75)] text-white dark:bg-[oklch(0.62_0.12_75)]",
	blue: "bg-[oklch(0.58_0.15_255)] text-white dark:bg-[oklch(0.62_0.15_255)]",
	cyan: "bg-[oklch(0.58_0.1_210)] text-white dark:bg-[oklch(0.62_0.1_210)]",
	green: "bg-[oklch(0.58_0.13_160)] text-white dark:bg-[oklch(0.62_0.13_160)]",
	indigo: "bg-[oklch(0.56_0.17_278)] text-white dark:bg-[oklch(0.62_0.16_278)]",
	ink: "bg-foreground text-background",
	lime: "bg-[oklch(0.58_0.13_130)] text-white dark:bg-[oklch(0.62_0.13_130)]",
	neutral: "bg-[oklch(0.58_0.01_84)] text-white dark:bg-[oklch(0.5_0.01_84)]",
	orange: "bg-[oklch(0.6_0.15_50)] text-white dark:bg-[oklch(0.62_0.15_50)]",
	pink: "bg-[oklch(0.58_0.17_350)] text-white dark:bg-[oklch(0.62_0.17_350)]",
	red: "bg-[oklch(0.57_0.19_27)] text-white dark:bg-[oklch(0.6_0.19_27)]",
	violet: "bg-[oklch(0.56_0.17_300)] text-white dark:bg-[oklch(0.62_0.17_300)]",
};

/** A word on a soft fill that works on the page and on a frame. */
const WORD =
	"inline-flex items-center gap-1 bg-foreground/[0.06] font-medium text-foreground/70";

/** A word badge in a row or a table. */
export const BADGE_WORD = `${WORD} h-[22px] shrink-0 whitespace-nowrap rounded-[7px] px-2 text-[12px]`;

/** A word badge on a page, such as a tag. */
export const BADGE_WORD_PAGE = `${WORD} h-7 rounded-lg px-2.5 text-[12.5px]`;

/** What a badge adds when it is a link or a button. */
export const BADGE_LINK =
	"outline-none transition-colors hover:bg-foreground/[0.11] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
