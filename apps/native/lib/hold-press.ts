/** How long a finger rests on the heart before the reactions open. */
export const HOLD_MS = 400;
/** How far a finger can move and still press or hold. */
const MOVE_LIMIT = 10;

export interface Point {
	x: number;
	y: number;
}

/**
 * Follows one finger on a button, so that a finger that moved does nothing
 * when it is let go. A press from a screen reader or a keyboard has no place
 * on the screen and always counts.
 */
export function createPressWatch() {
	let from: Point | null = null;
	let moved = false;
	const move = (to: Point) => {
		// Without a place the distance is not a number, and never too far.
		if (from && Math.hypot(to.x - from.x, to.y - from.y) > MOVE_LIMIT) {
			moved = true;
		}
	};
	return {
		/** Whether letting go here is a press. */
		end(at: Point): boolean {
			move(at);
			const pressed = !(moved && Number.isFinite(at.x));
			from = null;
			moved = false;
			return pressed;
		},
		move,
		start(at: Point): void {
			from = at;
			moved = false;
		},
	};
}
