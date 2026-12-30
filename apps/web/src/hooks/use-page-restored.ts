"use client";

import { useEffect } from "react";

/**
 * Calls `onRestored` when Back shows this page from the browser's memory, as
 * it was left. A button that sent the visitor to another site would otherwise
 * stay busy until a reload. Pass a stable function (useCallback).
 */
export function usePageRestored(onRestored: () => void) {
	useEffect(() => {
		const shown = (event: PageTransitionEvent) => {
			if (event.persisted) {
				onRestored();
			}
		};
		window.addEventListener("pageshow", shown);
		return () => window.removeEventListener("pageshow", shown);
	}, [onRestored]);
}
