"use client";

import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { DataGridCellWrapper } from "@updatenight/ui/components/data-grid/cells/data-grid-cell-wrapper";
import { Input } from "@updatenight/ui/components/input";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@updatenight/ui/components/popover";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { useFileCellHandlers } from "@updatenight/ui/hooks/data-grid/use-file-cell-handlers";
import { useBadgeOverflow } from "@updatenight/ui/hooks/use-badge-overflow";
import { getCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import { getFileIcon } from "@updatenight/ui/lib/data-grid/icons";
import { getLineCount } from "@updatenight/ui/lib/data-grid/layout";
import type {
	DataGridCellProps,
	FileCellData,
} from "@updatenight/ui/lib/data-grid/types";
import { formatFileSize } from "@updatenight/ui/lib/data-grid/values";
import { cn } from "@updatenight/ui/lib/utils";
import { Upload, X } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: file cell handles upload, delete, drag states
export function FileCell<TData>({
	cell,
	tableMeta,
	rowIndex,
	columnId,
	rowHeight,
	isFocused,
	isEditing,
	isSelected,
	isSearchMatch,
	isActiveSearchMatch,
	readOnly,
}: DataGridCellProps<TData>) {
	const cellValue = React.useMemo(
		() => (cell.getValue() as FileCellData[]) ?? [],
		[cell]
	);

	const cellKey = getCellKey(rowIndex, columnId);
	const prevCellKeyRef = React.useRef(cellKey);

	const labelId = React.useId();
	const descriptionId = React.useId();

	const [files, setFiles] = React.useState<FileCellData[]>(cellValue);
	const [uploadingFiles, setUploadingFiles] = React.useState<Set<string>>(
		new Set()
	);
	const [deletingFiles, setDeletingFiles] = React.useState<Set<string>>(
		new Set()
	);
	const [isDraggingOver, setIsDraggingOver] = React.useState(false);
	const [isDragging, setIsDragging] = React.useState(false);
	const [error, setError] = React.useState<string | null>(null);

	const isUploading = uploadingFiles.size > 0;
	const isDeleting = deletingFiles.size > 0;
	const isPending = isUploading || isDeleting;
	const containerRef = React.useRef<HTMLDivElement>(null);
	const fileInputRef = React.useRef<HTMLInputElement>(null);
	const dropzoneRef = React.useRef<HTMLDivElement>(null);
	const cellOpts = cell.column.columnDef.meta?.cell;
	const sideOffset = -(containerRef.current?.clientHeight ?? 0);

	const fileCellOpts = cellOpts?.variant === "file" ? cellOpts : null;
	const maxFileSize = fileCellOpts?.maxFileSize ?? 10 * 1024 * 1024;
	const maxFiles = fileCellOpts?.maxFiles ?? 10;
	const accept = fileCellOpts?.accept;
	const multiple = fileCellOpts?.multiple ?? false;

	const acceptedTypes = React.useMemo(
		() => (accept ? accept.split(",").map((t) => t.trim()) : null),
		[accept]
	);

	const prevCellValueRef = React.useRef(cellValue);
	if (cellValue !== prevCellValueRef.current) {
		prevCellValueRef.current = cellValue;
		for (const file of files) {
			if (file.url) {
				URL.revokeObjectURL(file.url);
			}
		}
		setFiles(cellValue);
		setError(null);
	}

	if (prevCellKeyRef.current !== cellKey) {
		prevCellKeyRef.current = cellKey;
		setError(null);
	}

	const {
		clearAll,
		onCellDragEnter,
		onCellDragLeave,
		onCellDragOver,
		onCellDrop,
		onDropzoneClick,
		onDropzoneDragEnter,
		onDropzoneDragLeave,
		onDropzoneDragOver,
		onDropzoneDrop,
		onDropzoneKeyDown,
		onFileInputChange,
		removeFile,
	} = useFileCellHandlers({
		acceptedTypes,
		columnId,
		fileInputRef,
		files,
		isPending,
		maxFileSize,
		maxFiles,
		readOnly,
		rowIndex,
		setDeletingFiles,
		setError,
		setFiles,
		setIsDragging,
		setIsDraggingOver,
		setUploadingFiles,
		tableMeta,
	});

	const onOpenChange = React.useCallback(
		(open: boolean) => {
			if (open && !readOnly) {
				setError(null);
				tableMeta?.onCellEditingStart?.(rowIndex, columnId);
			} else {
				setError(null);
				tableMeta?.onCellEditingStop?.();
			}
		},
		[tableMeta, rowIndex, columnId, readOnly]
	);

	const onKeyDownCapture = React.useCallback((event: React.KeyboardEvent) => {
		if (event.key === "Escape") {
			event.stopPropagation();
		}
	}, []);

	React.useEffect(() => {
		if (!isEditing) {
			return;
		}
		queueMicrotask(() => {
			dropzoneRef.current?.focus();
		});
	}, [isEditing]);

	const onWrapperKeyDown = React.useCallback(
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: file cell keyboard interaction handler
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (isEditing) {
				if (event.key === "Escape") {
					event.preventDefault();
					setFiles(cellValue);
					setError(null);
					tableMeta?.onCellEditingStop?.();
				} else if (event.key === " ") {
					event.preventDefault();
					onDropzoneClick();
				} else if (event.key === "Tab") {
					event.preventDefault();
					tableMeta?.onCellEditingStop?.({
						direction: event.shiftKey ? "left" : "right",
					});
				}
			} else if (isFocused && event.key === "Enter") {
				event.preventDefault();
				tableMeta?.onCellEditingStart?.(rowIndex, columnId);
			} else if (isFocused && event.key === "Tab") {
				event.preventDefault();
				tableMeta?.onCellEditingStop?.({
					direction: event.shiftKey ? "left" : "right",
				});
			}
		},
		[
			isEditing,
			isFocused,
			cellValue,
			tableMeta,
			onDropzoneClick,
			rowIndex,
			columnId,
		]
	);

	React.useEffect(
		() => () => {
			for (const file of files) {
				if (file.url) {
					URL.revokeObjectURL(file.url);
				}
			}
		},
		[files]
	);

	const lineCount = getLineCount(rowHeight);

	const { visibleItems: visibleFiles, hiddenCount: hiddenFileCount } =
		useBadgeOverflow({
			items: files,
			getLabel: (file) => file.name,
			containerRef,
			lineCount,
			cacheKeyPrefix: "file",
			iconSize: 12,
			maxWidth: 100,
		});

	let dropzoneDescription: string;
	if (maxFileSize) {
		dropzoneDescription = `Max size: ${formatFileSize(maxFileSize)}${maxFiles ? ` • Max ${maxFiles} files` : ""}`;
	} else if (maxFiles) {
		dropzoneDescription = `Max ${maxFiles} files`;
	} else {
		dropzoneDescription = "Select files to upload";
	}

	return (
		<DataGridCellWrapper<TData>
			cell={cell}
			className={cn({
				"ring-1 ring-primary/80 ring-inset": isDraggingOver,
			})}
			columnId={columnId}
			isActiveSearchMatch={isActiveSearchMatch}
			isEditing={isEditing}
			isFocused={isFocused}
			isSearchMatch={isSearchMatch}
			isSelected={isSelected}
			onDragEnter={onCellDragEnter}
			onDragLeave={onCellDragLeave}
			onDragOver={onCellDragOver}
			onDrop={onCellDrop}
			onKeyDown={onWrapperKeyDown}
			readOnly={readOnly}
			ref={containerRef}
			rowHeight={rowHeight}
			rowIndex={rowIndex}
			tableMeta={tableMeta}
		>
			{isEditing ? (
				<Popover onOpenChange={onOpenChange} open={isEditing}>
					<PopoverAnchor render={<div className="absolute inset-0" />} />
					<PopoverContent
						align="start"
						className="w-[400px] rounded-none p-0"
						data-grid-cell-editor=""
						onKeyDownCapture={onKeyDownCapture}
						sideOffset={sideOffset}
					>
						<div className="flex flex-col gap-2 p-3">
							<span className="sr-only" id={labelId}>
								File upload
							</span>
							{/* biome-ignore lint/a11y/useSemanticElements lint/a11y/noNoninteractiveElementInteractions: dropzone requires div with drag/click handlers and role="region"; no native element supports all drag events */}
							<div
								aria-describedby={descriptionId}
								aria-disabled={isPending}
								aria-invalid={!!error}
								aria-labelledby={labelId}
								className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 outline-none transition-colors hover:bg-accent/30 focus-visible:border-ring/50 data-disabled:pointer-events-none data-dragging:border-primary/30 data-invalid:border-destructive data-dragging:bg-accent/30 data-disabled:opacity-50 data-invalid:ring-destructive/20"
								data-disabled={isPending ? "" : undefined}
								data-dragging={isDragging ? "" : undefined}
								data-invalid={error ? "" : undefined}
								onClick={onDropzoneClick}
								onDragEnter={onDropzoneDragEnter}
								onDragLeave={onDropzoneDragLeave}
								onDragOver={onDropzoneDragOver}
								onDrop={onDropzoneDrop}
								onKeyDown={onDropzoneKeyDown}
								ref={dropzoneRef}
								role="region"
								tabIndex={isDragging || isPending ? -1 : 0}
							>
								<Upload className="size-8 text-muted-foreground" />
								<div className="text-center text-sm">
									<p className="font-medium">
										{isDragging ? "Drop files here" : "Drag files here"}
									</p>
									<p className="text-muted-foreground text-xs">
										or click to browse
									</p>
								</div>
								<p className="text-muted-foreground text-xs" id={descriptionId}>
									{dropzoneDescription}
								</p>
							</div>
							<Input
								accept={accept}
								aria-describedby={descriptionId}
								aria-labelledby={labelId}
								className="sr-only"
								multiple={multiple}
								onChange={onFileInputChange}
								ref={fileInputRef}
								type="file"
							/>
							{files.length > 0 && (
								<div className="flex flex-col gap-2">
									<div className="flex items-center justify-between">
										<p className="font-medium text-muted-foreground text-xs">
											{files.length} {files.length === 1 ? "file" : "files"}
										</p>
										<Button
											className="h-6 text-muted-foreground text-xs"
											disabled={isPending}
											onClick={clearAll}
											size="sm"
											type="button"
											variant="ghost"
										>
											Clear all
										</Button>
									</div>
									<div className="max-h-[200px] space-y-1 overflow-y-auto">
										{files.map((file) => {
											const FileIcon = getFileIcon(file.type);
											const isFileUploading = uploadingFiles.has(file.id);
											const isFileDeleting = deletingFiles.has(file.id);
											const isFilePending = isFileUploading || isFileDeleting;
											let fileStatus: string;
											if (isFileUploading) {
												fileStatus = "Uploading...";
											} else if (isFileDeleting) {
												fileStatus = "Deleting...";
											} else {
												fileStatus = formatFileSize(file.size);
											}

											return (
												<div
													className="flex items-center gap-2 rounded-md border bg-muted/50 px-2 py-1.5 data-pending:opacity-60"
													data-pending={isFilePending ? "" : undefined}
													key={file.id}
												>
													{FileIcon && (
														<FileIcon className="size-4 shrink-0 text-muted-foreground" />
													)}
													<div className="flex-1 overflow-hidden">
														<p className="truncate text-sm">{file.name}</p>
														<p className="text-muted-foreground text-xs">
															{fileStatus}
														</p>
													</div>
													<Button
														className="size-5 rounded-sm"
														disabled={isPending}
														onClick={() => removeFile(file.id)}
														size="icon"
														type="button"
														variant="ghost"
													>
														<X className="size-3" />
													</Button>
												</div>
											);
										})}
									</div>
								</div>
							)}
						</div>
					</PopoverContent>
				</Popover>
			) : null}
			{isDraggingOver && (
				<div className="flex items-center justify-center gap-2 text-primary text-sm">
					<Upload className="size-4" />
					<span>Drop files here</span>
				</div>
			)}
			{!isDraggingOver && files.length > 0 && (
				<div className="flex flex-wrap items-center gap-1 overflow-hidden">
					{visibleFiles.map((file) => {
						const isUploading = uploadingFiles.has(file.id);

						if (isUploading) {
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
					{hiddenFileCount > 0 && (
						<Badge
							className="px-1.5 py-px text-muted-foreground"
							variant="outline"
						>
							+{hiddenFileCount}
						</Badge>
					)}
				</div>
			)}
		</DataGridCellWrapper>
	);
}
