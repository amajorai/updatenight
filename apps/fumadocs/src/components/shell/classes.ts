/*
 * Class lists of the web app that only the docs reuse, copied as they are:
 * the search field of the app's right column (RailSearch in
 * apps/web/src/components/network-layout.tsx) and its round ghost icon
 * buttons. global.css gives the docs the app's tokens, so the same classes
 * draw the same thing.
 */

/** The search field of the app's right column. */
export const SEARCH_FIELD =
  "flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-full bg-frame px-4 text-left text-[14.5px] text-foreground/50 outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** A round icon button, as the app's ghost icon buttons. */
export const ICON_BUTTON =
  "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:bg-frame hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
