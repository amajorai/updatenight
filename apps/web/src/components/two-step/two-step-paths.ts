/** The page that sets up two-step sign-in. */
export const TWO_STEP_HREF = "/account/two-step";

/** The same page, leading on to `next`. */
export function twoStepHref(next?: string): string {
	return next
		? `${TWO_STEP_HREF}?next=${encodeURIComponent(next)}`
		: TWO_STEP_HREF;
}
