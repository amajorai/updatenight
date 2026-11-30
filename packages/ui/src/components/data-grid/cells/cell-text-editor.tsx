"use client";

import type { TextCellEditor } from "@updatenight/ui/hooks/data-grid/use-text-cell-editor";
import { cn } from "@updatenight/ui/lib/utils";

/** The contentEditable element of the short text and URL cells. */
export function CellTextEditor({
	editor,
	isEditing,
}: {
	editor: TextCellEditor;
	isEditing: boolean;
}) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: contenteditable div requires role="textbox" for ARIA; <input> does not support rich text editing
		<div
			className={cn("size-full overflow-hidden outline-none", {
				"whitespace-nowrap **:inline **:whitespace-nowrap [&_br]:hidden":
					isEditing,
			})}
			contentEditable={isEditing}
			data-slot="grid-cell-content"
			role="textbox"
			suppressContentEditableWarning
			tabIndex={-1}
			{...editor.editorProps}
		>
			{isEditing ? "" : editor.value}
		</div>
	);
}
