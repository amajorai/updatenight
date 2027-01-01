import { type CSSProperties, useEffect, useState } from "react";

/** Below this, a shrunken visual viewport is browser chrome, not a keyboard. */
const KEYBOARD_MIN_INSET = 120;

/**
 * How much of the screen the on-screen keyboard covers, and how far the
 * browser scrolled the page to show the focused field. The keyboard covers
 * the bottom of the page without resizing it, so the drawer steps up by this.
 * Undefined while there is no keyboard.
 */
export function useKeyboardInset(): CSSProperties | undefined {
	const [inset, setInset] = useState<CSSProperties | undefined>(undefined);
	useEffect(() => {
		const visual = window.visualViewport;
		if (!visual) {
			return;
		}
		const update = () => {
			const covered = window.innerHeight - visual.height - visual.offsetTop;
			setInset(
				covered >= KEYBOARD_MIN_INSET
					? { bottom: covered, top: visual.offsetTop }
					: undefined
			);
		};
		update();
		visual.addEventListener("resize", update);
		visual.addEventListener("scroll", update);
		return () => {
			visual.removeEventListener("resize", update);
			visual.removeEventListener("scroll", update);
		};
	}, []);
	return inset;
}
