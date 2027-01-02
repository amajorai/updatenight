/**
 * Tells when a person is at the page, so that a visit is only counted then.
 *
 * Most automated visits open one page, often the sign in page, and leave:
 * they run its scripts but never move, tap or type. So the analytics script
 * loads, and a page view is counted, at the first of these on the page. A
 * scroll is not one of them, because browsers also scroll by themselves.
 *
 * Nothing is stored: the answer holds until the page is loaded again.
 */
const SIGNS = [
	"click",
	"keydown",
	"pointerdown",
	"pointermove",
	"touchstart",
	"wheel",
] as const;

/** Whether an event came from the person, not from a script on the page. */
const byPerson = (event: Event) => event.isTrusted;

/**
 * A watch on one window: the returned function runs `then` once, as soon as
 * a person is there, and at once when one was seen before. It answers a
 * function that takes the wish back.
 */
export function personWatch(
	target: () => EventTarget,
	counts: (event: Event) => boolean = byPerson
): (then: () => void) => () => void {
	const waiting = new Set<() => void>();
	let here = false;
	let listening = false;

	const onSign = (event: Event) => {
		if (!counts(event)) {
			return;
		}
		here = true;
		for (const sign of SIGNS) {
			target().removeEventListener(sign, onSign, true);
		}
		const ready = [...waiting];
		waiting.clear();
		for (const then of ready) {
			then();
		}
	};

	return (then) => {
		if (here) {
			then();
			return () => undefined;
		}
		// Each wish is its own, also when the same function is given twice.
		const wish = () => then();
		waiting.add(wish);
		if (!listening) {
			listening = true;
			for (const sign of SIGNS) {
				target().addEventListener(sign, onSign, {
					capture: true,
					passive: true,
				});
			}
		}
		return () => {
			waiting.delete(wish);
		};
	};
}

/** Runs the function once a person is at this page. Browser only. */
export const whenPersonHere = personWatch(() => window);
