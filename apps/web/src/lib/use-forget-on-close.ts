import { useEffect, useRef } from "react";
import { forgetKeptPagesAction } from "@/src/actions/kept-pages";

/**
 * For a panel that changes what a page lists: once it is no longer `busy`
 * (open, or still saving), the pages the router kept are read again, so the
 * list does not move under an open panel. Call what it returns on a change.
 */
export function useForgetOnClose(busy: boolean): () => void {
	const changed = useRef(false);
	useEffect(() => {
		if (!busy && changed.current) {
			changed.current = false;
			forgetKeptPagesAction().catch(() => undefined);
		}
	}, [busy]);
	return () => {
		changed.current = true;
	};
}
