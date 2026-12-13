"use client";

import type { QuickSearchResult } from "@updatenight/types";
import { useEffect, useState } from "react";
import { apiBase } from "@/src/lib/api-base";
import { searchQuery } from "./composer-model";

/** Typing this long without a key starts the search. */
const DEBOUNCE_MS = 150;
const HTTP_TOO_MANY = 429;

export interface QuickSearchState {
	/** The server's words when the search could not run, such as its limit. */
	error: string | null;
	loading: boolean;
	/** The last results, kept while the next ones load. */
	result: QuickSearchResult | null;
}

const IDLE: QuickSearchState = { error: null, loading: false, result: null };

async function fetchQuickSearch(
	q: string,
	signal: AbortSignal
): Promise<QuickSearchResult> {
	const response = await fetch(
		`${apiBase()}/api/community/quick-search?q=${encodeURIComponent(q)}`,
		{ credentials: "include", signal }
	);
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as {
			error?: unknown;
		} | null;
		const message =
			response.status === HTTP_TOO_MANY && typeof body?.error === "string"
				? body.error
				: "Search is not working right now. Try again in a moment.";
		throw new Error(message);
	}
	return (await response.json()) as QuickSearchResult;
}

/**
 * Live results for the dock's Search tab: from two characters, 150ms after
 * the last key, with the request before it stopped. The old results stay
 * while new ones load, so the panel does not jump.
 */
export function useQuickSearch(text: string, enabled: boolean) {
	const q = enabled ? searchQuery(text) : null;
	const [state, setState] = useState<QuickSearchState>(IDLE);

	useEffect(() => {
		if (!q) {
			setState(IDLE);
			return;
		}
		const controller = new AbortController();
		setState((current) => ({ ...current, error: null, loading: true }));
		const timer = window.setTimeout(() => {
			fetchQuickSearch(q, controller.signal)
				.then((result) => setState({ error: null, loading: false, result }))
				.catch((error: unknown) => {
					if (controller.signal.aborted) {
						return;
					}
					setState({
						error: error instanceof Error ? error.message : String(error),
						loading: false,
						result: null,
					});
				});
		}, DEBOUNCE_MS);
		return () => {
			window.clearTimeout(timer);
			controller.abort();
		};
	}, [q]);

	return { ...state, q };
}
