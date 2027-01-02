"use client";

import type { KeyboardEvent } from "react";
import { useState } from "react";
import { searchPageHref, searchRows, stepRow } from "./composer-model";
import { useQuickSearch } from "./use-quick-search";

/** The dock's Search tab: its words, its results and the keys that move in them. */
export function useDockSearch({
	on,
	onGo,
}: {
	/** The Search tab is open. */
	on: boolean;
	/** Opens a result, or the full search page. */
	onGo: (href: string) => void;
}) {
	const [query, setQuery] = useState("");
	const [closed, setClosed] = useState(false);
	const [activeIndex, setActiveIndex] = useState(-1);
	const found = useQuickSearch(query, on);
	const rows = found.result ? searchRows(found.result) : [];
	const panelOpen =
		on &&
		!closed &&
		found.q !== null &&
		(found.result !== null || found.error !== null);

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			setClosed(false);
			setActiveIndex((index) =>
				stepRow(index, rows.length, event.key === "ArrowDown" ? 1 : -1)
			);
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			const row = panelOpen ? rows[activeIndex] : undefined;
			const href = row?.href ?? (found.q ? searchPageHref(found.q) : null);
			if (href) {
				onGo(href);
			}
		}
	}

	return {
		activeIndex,
		activeRow: panelOpen ? rows[activeIndex] : undefined,
		closePanel(forget = false) {
			setClosed(true);
			if (forget) {
				setActiveIndex(-1);
			}
		},
		found,
		onKeyDown,
		openPanel: () => setClosed(false),
		panelOpen,
		query,
		rows,
		/** New words, typed or carried along from another tab. */
		search(words: string) {
			setQuery(words);
			setClosed(false);
			setActiveIndex(-1);
		},
	};
}
