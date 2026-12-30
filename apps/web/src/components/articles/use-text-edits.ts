"use client";

import { type RefObject, useCallback, useRef } from "react";
import { edited, type Selected, type TextEdit } from "@/src/lib/article-edits";

/**
 * Runs the edits of the toolbar on the text box. An edit is typed in for the
 * writer where the browser can, so undo takes it back like any other typing.
 */
export function useTextEdits(
	box: RefObject<HTMLTextAreaElement | null>,
	onChange: (text: string) => void
) {
	/** What to select once the box has the focus again. */
	const next = useRef<{ end: number; start: number } | null>(null);

	const selected = useCallback((): Selected => {
		const element = box.current;
		return {
			end: element?.selectionEnd ?? 0,
			start: element?.selectionStart ?? 0,
			text: element?.value ?? "",
		};
	}, [box]);

	const restore = useCallback(() => {
		const element = box.current;
		if (next.current && element && document.activeElement === element) {
			element.setSelectionRange(next.current.start, next.current.end);
			next.current = null;
		}
	}, [box]);

	const apply = useCallback(
		(edit: TextEdit, text: string) => {
			const element = box.current;
			if (!element) {
				return;
			}
			next.current = { end: edit.selectEnd, start: edit.selectStart };
			element.focus();
			let typed = false;
			if (document.activeElement === element) {
				element.setSelectionRange(edit.from, edit.to);
				typed = edit.insert
					? document.execCommand("insertText", false, edit.insert)
					: document.execCommand("delete");
			}
			if (!typed) {
				onChange(edited(text, edit));
				requestAnimationFrame(restore);
				return;
			}
			// At once: the next key may come before the next frame.
			restore();
		},
		[box, onChange, restore]
	);

	/** Changes the selected words. */
	const edit = useCallback(
		(change: (now: Selected) => TextEdit) => {
			const now = selected();
			apply(change(now), now.text);
		},
		[apply, selected]
	);

	return { apply, edit, restore, selected };
}
