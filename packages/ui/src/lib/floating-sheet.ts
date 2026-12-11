/**
 * Every drawer and bottom sheet floats as a card: it sits 8px from the
 * screen's sides and bottom on phones and 12px from `sm` up, clear of the
 * home bar, with all four corners rounded. The shared Drawer and Sheet use
 * the same insets; sheets built by hand take these classes, so they match.
 */
export const FLOAT_BOTTOM =
	"inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] sm:inset-x-3 sm:bottom-[calc(0.75rem+env(safe-area-inset-bottom))]";

/** The same gap as padding, for a full-screen layer that holds the card. */
export const FLOAT_BOTTOM_PAD =
	"px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:px-3 sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))]";
