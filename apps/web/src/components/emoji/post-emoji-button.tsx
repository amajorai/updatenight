"use client";

import { useEditorRef } from "platejs/react";
import { EmojiButton } from "./emoji-button";

/** The emoji button of the post editor: it writes at the editor's cursor. */
export function PostEmojiButton({
	onHeldChange,
}: {
	onHeldChange: (held: boolean) => void;
}) {
	const editor = useEditorRef();
	return (
		<EmojiButton
			onBack={() => editor.tf.focus()}
			onHeldChange={onHeldChange}
			onInsert={(emoji) => {
				// The editor keeps its cursor while the focus is in the picker.
				if (!editor.selection) {
					editor.tf.select(editor.api.end([]));
				}
				editor.tf.insertText(emoji);
			}}
		/>
	);
}
