/**
 * Which phone drawers are on the screen right now. They cover the lower half
 * of a phone, where toasts normally show, so the Toaster asks here and keeps
 * its toasts off a drawer's buttons (see components/sonner.tsx).
 */

const drawers = new Set<symbol>();
const listeners = new Set<() => void>();

function tell() {
	for (const listener of listeners) {
		listener();
	}
}

/** Counts one more drawer; call the result when it has left the screen. */
export function drawerShown(): () => void {
	const drawer = Symbol("drawer");
	drawers.add(drawer);
	tell();
	return () => {
		if (drawers.delete(drawer)) {
			tell();
		}
	};
}

export function anyDrawerShown(): boolean {
	return drawers.size > 0;
}

export function onDrawersChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/**
 * Whether toasts belong at the top of the screen. They go there as soon as a
 * drawer opens, and stay until the last of them is gone, so a toast that
 * outlives its drawer does not jump back down while someone reads it.
 */
export function toastsGoOnTop(
	drawerOpen: boolean,
	onTopNow: boolean,
	toasts: number
): boolean {
	return drawerOpen || (onTopNow && toasts > 0);
}
