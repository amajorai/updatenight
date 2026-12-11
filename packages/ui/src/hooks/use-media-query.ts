import { useCallback, useSyncExternalStore } from "react";

/**
 * Phone widths: everything below Tailwind's `sm` (640px). The same line the
 * `sm:` classes on dialogs use, so a dialog's desktop width never lands on
 * the phone drawer.
 */
export const PHONE_QUERY = "(max-width: 639.98px)";

/**
 * Whether a media query matches, read straight from the browser so the first
 * render after hydration is already right. On the server it is false.
 */
export function useMediaQuery(query: string): boolean {
	const subscribe = useCallback(
		(notify: () => void) => {
			const list = window.matchMedia(query);
			list.addEventListener("change", notify);
			return () => list.removeEventListener("change", notify);
		},
		[query]
	);
	return useSyncExternalStore(
		subscribe,
		() => window.matchMedia(query).matches,
		() => false
	);
}

/** True on phone widths (below 640px). */
export function useIsPhone(): boolean {
	return useMediaQuery(PHONE_QUERY);
}
