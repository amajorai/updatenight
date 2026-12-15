"use client";

import { useSearchParams } from "next/navigation";
import { useCallback } from "react";
import {
	type PersonSheet,
	type PersonTab,
	personSheetOf,
	personTabOf,
} from "@/src/lib/person-page";

/** Marks a history entry whose sheet was opened on this page. */
const OPENED_HERE = "personSheetOpenedHere";

/**
 * The custom state of the current entry. Next.js keeps its own state next to
 * it; passing that back in would stop it from seeing the new address.
 */
function ownState(): Record<string, true> | null {
	return window.history.state?.[OPENED_HERE] ? { [OPENED_HERE]: true } : null;
}

/** The current address with some of its query changed (null removes). */
function addressWith(changes: Record<string, string | null>): string {
	const url = new URL(window.location.href);
	for (const [key, value] of Object.entries(changes)) {
		if (value === null) {
			url.searchParams.delete(key);
		} else {
			url.searchParams.set(key, value);
		}
	}
	return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * The tab and the open sheet of a person's page, kept in its address so a
 * reload and Back and Forward keep them. A tab replaces the address; a sheet
 * adds a history entry, so Back closes it.
 */
export function usePersonState() {
	const params = useSearchParams();
	const tab = personTabOf(params.get("tab"));
	const sheet = personSheetOf(params.get("sheet"));

	const setTab = useCallback((next: PersonTab) => {
		window.history.replaceState(
			ownState(),
			"",
			addressWith({ tab: next === "projects" ? null : next })
		);
	}, []);

	const openSheet = useCallback((next: PersonSheet) => {
		window.history.pushState(
			{ [OPENED_HERE]: true },
			"",
			addressWith({ sheet: next })
		);
	}, []);

	const closeSheet = useCallback(() => {
		// Opened here: going back closes it, so Forward opens it again.
		if (window.history.state?.[OPENED_HERE]) {
			window.history.back();
			return;
		}
		window.history.replaceState(null, "", addressWith({ sheet: null }));
	}, []);

	return { closeSheet, openSheet, setTab, sheet, tab };
}
