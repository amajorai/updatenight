"use client";

import { CellTextEditor } from "@updatenight/ui/components/data-grid/cells/cell-text-editor";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import { useTextCellEditor } from "@updatenight/ui/hooks/data-grid/use-text-cell-editor";
import { getDataGridColumnLabel } from "@updatenight/ui/lib/data-grid/column-label";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
import { getUrlHref } from "@updatenight/ui/lib/data-grid/values";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";
import { toast } from "sonner";

/** A cleared URL is stored as null, not as an empty string. */
function parseUrl(text: string): string | null {
	return text.trim() || null;
}

export function UrlCell<TData>(props: DataGridCellProps<TData>) {
	const { isEditing, isFocused } = props;
	const editor = useTextCellEditor(props, parseUrl);
	const { value } = editor;

	const onLinkClick = React.useCallback(
		(event: React.MouseEvent<HTMLAnchorElement>) => {
			if (isEditing) {
				event.preventDefault();
				return;
			}

			// Check if URL was rejected due to dangerous protocol
			const href = getUrlHref(value);
			if (!href) {
				event.preventDefault();
				toast.error("Invalid URL", {
					description:
						"URL contains a dangerous protocol (javascript:, data:, vbscript:, or file:)",
				});
				return;
			}

			// Stop propagation to prevent grid from interfering with link navigation
			event.stopPropagation();
		},
		[isEditing, value]
	);

	const displayValue = isEditing ? "" : value;
	const urlHref = displayValue ? getUrlHref(displayValue) : "";
	const isDangerousUrl = displayValue && !urlHref;

	return (
		<DataGridCellWrapper<TData> {...props} onKeyDown={editor.onWrapperKeyDown}>
			{!isEditing && displayValue ? (
				<div
					className="size-full overflow-hidden"
					data-slot="grid-cell-content"
				>
					<a
						className="truncate text-primary underline decoration-primary/30 underline-offset-2 hover:decoration-primary/60 data-invalid:cursor-not-allowed data-focused:text-foreground data-invalid:text-destructive data-focused:decoration-foreground/50 data-invalid:decoration-destructive/50 data-focused:hover:decoration-foreground/70 data-invalid:hover:decoration-destructive/70"
						data-focused={isFocused && !isDangerousUrl ? "" : undefined}
						data-invalid={isDangerousUrl ? "" : undefined}
						href={urlHref}
						onClick={onLinkClick}
						rel="noopener noreferrer"
						target="_blank"
					>
						{displayValue}
					</a>
				</div>
			) : (
				<CellTextEditor
					editor={editor}
					isEditing={isEditing}
					label={getDataGridColumnLabel(props.cell.column)}
				/>
			)}
		</DataGridCellWrapper>
	);
}
