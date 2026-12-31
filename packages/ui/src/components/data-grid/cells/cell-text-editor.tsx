"use client";

import type { TextCellEditor } from "@updatenight/ui/hooks/data-grid/use-text-cell-editor";
import { cn } from "@updatenight/ui/lib/utils";

/** The contentEditable element of the short text and URL cells. */
export function CellTextEditor({
	editor,
	isEditing,
	label,
}: {
	editor: TextCellEditor;
	isEditing: boolean;
	/** The name of the column. */
	label: string;
}) {
	return (
		<div
			className={cn("size-full overflow-hidden outline-none", {
				"whitespace-nowrap **:inline **:whitespace-nowrap [&_br]:hidden":
					isEditing,
			})}
			contentEditable={isEditing}
			data-slot="grid-cell-content"
			suppressContentEditableWarning
			tabIndex={-1}
			{...(isEditing ? { "aria-label": label, role: "textbox" } : {})}
			{...editor.editorProps}
		>
			{isEditing ? "" : editor.value}
		</div>
	);
}
