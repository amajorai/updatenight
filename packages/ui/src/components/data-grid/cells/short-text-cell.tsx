"use client";

import { CellTextEditor } from "@updatenight/ui/components/data-grid/cells/cell-text-editor";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import { useTextCellEditor } from "@updatenight/ui/hooks/data-grid/use-text-cell-editor";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";

function parseShortText(text: string): string {
	return text;
}

export function ShortTextCell<TData>(props: DataGridCellProps<TData>) {
	const editor = useTextCellEditor(props, parseShortText);

	return (
		<DataGridCellWrapper<TData> {...props} onKeyDown={editor.onWrapperKeyDown}>
			<CellTextEditor
				editor={editor}
				isEditing={props.isEditing}
				label={getDataGridColumnLabel(props.cell.column)}
			/>
		</DataGridCellWrapper>
	);
}
