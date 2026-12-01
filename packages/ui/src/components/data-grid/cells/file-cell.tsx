"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { CellBadgeList } from "@updatenight/ui/components/data-grid/cells/cell-badge-list";
import { CellEditorPopover } from "@updatenight/ui/components/data-grid/cells/cell-editor-popover";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import { FileCellEditor } from "@updatenight/ui/components/data-grid/cells/file-cell-editor";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { useFileCell } from "@updatenight/ui/hooks/data-grid/use-file-cell";
import { useBadgeOverflow } from "@updatenight/ui/hooks/use-badge-overflow";
import { getFileIcon } from "@updatenight/ui/lib/data-grid/icons";
import { getLineCount } from "@updatenight/ui/lib/data-grid/layout";
import type { DataGridCellProps } from "@updatenight/ui/lib/data-grid/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Upload } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

function stopEscape(event: React.KeyboardEvent) {
	if (event.key === "Escape") {
		event.stopPropagation();
	}
}

export function FileCell<TData>(props: DataGridCellProps<TData>) {
	const { isEditing, rowHeight } = props;
	const fileCell = useFileCell(props);
	const {
		cellDropTarget,
		containerRef,
		files,
		isDraggingOver,
		onOpenChange,
		onWrapperKeyDown,
		uploadingFiles,
	} = fileCell;

	const { visibleItems: visibleFiles, hiddenCount: hiddenFileCount } =
		useBadgeOverflow({
			items: files,
			getLabel: (file) => file.name,
			containerRef,
			lineCount: getLineCount(rowHeight),
			cacheKeyPrefix: "file",
			iconSize: 12,
			maxWidth: 100,
		});

	return (
		<DataGridCellWrapper<TData>
			{...props}
			className={cn({
				"ring-1 ring-primary/80 ring-inset": isDraggingOver,
			})}
			onKeyDown={onWrapperKeyDown}
			ref={containerRef}
			{...cellDropTarget}
		>
			{isEditing ? (
				<CellEditorPopover
					className="w-[400px]"
					containerRef={containerRef}
					onKeyDownCapture={stopEscape}
					onOpenChange={onOpenChange}
					open={isEditing}
				>
					<FileCellEditor fileCell={fileCell} />
				</CellEditorPopover>
			) : null}
			{isDraggingOver && (
				<div className="flex items-center justify-center gap-2 text-primary text-sm">
					<Upload className="size-4" />
					<span>Drop files here</span>
				</div>
			)}
			{!isDraggingOver && files.length > 0 && (
				<CellBadgeList hiddenCount={hiddenFileCount}>
					{visibleFiles.map((file) => {
						if (uploadingFiles.has(file.id)) {
							return (
								<Skeleton
									className="h-5 shrink-0 px-1.5"
									key={file.id}
									style={{
										width: `${Math.min(file.name.length * 8 + 30, 100)}px`,
									}}
								/>
							);
						}

						const FileIcon = getFileIcon(file.type);

						return (
							<Badge
								className="gap-1 px-1.5 py-px"
								key={file.id}
								variant="secondary"
							>
								{FileIcon && <FileIcon className="size-3 shrink-0" />}
								<span className="max-w-[100px] truncate">{file.name}</span>
							</Badge>
						);
					})}
				</CellBadgeList>
			)}
		</DataGridCellWrapper>
	);
}
