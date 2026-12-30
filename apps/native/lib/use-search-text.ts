import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { searchWords } from "@/lib/search-words";

/**
 * The text of a search field whose words live in the page address, so the
 * results are still there after Back. The address follows a moment after
 * typing stops, and a link that opens the page with other words fills the
 * field.
 */
export function useSearchText(
	param: string | string[] | undefined,
	waitMs: number,
) {
	const q = searchWords(param);
	const [text, setText] = useState(q);
	const written = useRef(q);

	const submit = useCallback((words: string) => {
		const next = searchWords(words);
		written.current = next;
		router.setParams({ q: next || undefined });
	}, []);

	useEffect(() => {
		if (q !== written.current) {
			written.current = q;
			setText(q);
		}
	}, [q]);

	// Only while this page is in front: setParams writes to the page in front,
	// so a late timer would put these words on the next page.
	useFocusEffect(
		useCallback(() => {
			const timer = setTimeout(() => {
				if (searchWords(text) !== q) {
					submit(text);
				}
			}, waitMs);
			return () => clearTimeout(timer);
		}, [text, q, submit, waitMs]),
	);

	return { q, setText, submit, text };
}
