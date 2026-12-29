"use client";

import { useSearchParams } from "next/navigation";
import { useCallback } from "react";
import {
	type PersonSheet,
	type PersonTab,
	personSheetOf,
	personTabOf,
} from "@/src/lib/person-page";

/**
 * How many history entries of this page the open sheet stands on: one when it
 * was opened from the page, one more for each sheet opened from a sheet.
 */
const SHEET_DEPTH = "personSheetDepth";

function sheetDepth(): number {
	return Number(window.history.state?.[SHEET_DEPTH]) || 0;
}

/**
 * The custom state of the current entry. Next.js keeps its own state next to
 * it; passing that back in would stop it from seeing the new address.
 */
function ownState(): Record<string, number> | null {
	const depth = sheetDepth();
	return depth > 0 ? { [SHEET_DEPTH]: depth } : null;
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
		const depth = sheetDepth();
		const isOpen = new URL(window.location.href).searchParams.has("sheet");
		window.history.pushState(
			// Over a sheet that came with the address there is no closed page to
			// go back to, so it stays without a depth.
			isOpen && depth === 0 ? null : { [SHEET_DEPTH]: depth + 1 },
			"",
			addressWith({ sheet: next })
		);
	}, []);

	const closeSheet = useCallback(() => {
		// Opened here: going back closes it, so Forward opens it again.
		const depth = sheetDepth();
		if (depth > 0) {
			window.history.go(-depth);
			return;
		}
		window.history.replaceState(null, "", addressWith({ sheet: null }));
	}, []);

	return { closeSheet, openSheet, setTab, sheet, tab };
}
