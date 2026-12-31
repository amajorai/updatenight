"use client";

import { type RefObject, useRef } from "react";
import { toast } from "sonner";
import { insertText } from "@/src/lib/insert-text";
import { EmojiButton } from "./emoji-button";

/** The emoji button of a plain text field: it writes at the field's cursor. */
export function FieldEmojiButton({
	className,
	field,
	max,
	onText,
}: {
	className?: string;
	field: RefObject<HTMLTextAreaElement | null>;
	/** The most characters the field takes. */
	max: number;
	onText: (text: string) => void;
}) {
	/** Where the cursor goes once the new text is in the field. */
	const cursor = useRef<number | null>(null);
	return (
		<EmojiButton
			className={className}
			iconClassName="size-5"
			onBack={() => {
				const { current } = field;
				current?.focus({ preventScroll: true });
				if (cursor.current !== null) {
					current?.setSelectionRange(cursor.current, cursor.current);
					cursor.current = null;
				}
			}}
			onInsert={(emoji) => {
				const { current } = field;
				if (!current) {
					return;
				}
				const { selectionEnd: end, selectionStart: start, value } = current;
				const next = insertText(value, { end, start }, emoji, max);
				if (!next) {
					toast.error("There is no room left for an emoji.");
					return;
				}
				cursor.current = next.cursor;
				onText(next.text);
			}}
		/>
	);
}
