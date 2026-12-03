/**
 * A small link inside a card whose title link stretches over the whole card
 * (news and catalog cards). It sits above that stretched link, so it gets its
 * own clicks and is its own tab stop with a visible focus ring. The `before`
 * layer grows the tap target to at least 24px high without moving anything
 * around it.
 */
export const CARD_INLINE_LINK =
	"relative z-10 rounded-sm outline-none underline-offset-2 before:absolute before:-inset-x-1 before:-inset-y-1.5 hover:underline focus-visible:ring-2 focus-visible:ring-ring";
