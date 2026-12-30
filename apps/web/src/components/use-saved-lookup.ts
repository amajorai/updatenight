"use client";

import { useEffect } from "react";
import { requestSaved } from "@/src/lib/saved-lookup";
import { useViewer } from "@/src/lib/use-viewer";

/**
 * Fills the bookmark of an entry the person saved before this page loaded,
 * when the page itself does not know (`initialSaved` is undefined). A visitor
 * who is signed out has no saves, so nothing is asked for them.
 */
export function useSavedLookup(
	entryId: string,
	initialSaved: boolean | undefined
) {
	const { signedIn } = useViewer(false);
	const unknown = initialSaved === undefined;
	useEffect(() => {
		if (signedIn && unknown) {
			requestSaved(entryId);
		}
	}, [entryId, signedIn, unknown]);
}
