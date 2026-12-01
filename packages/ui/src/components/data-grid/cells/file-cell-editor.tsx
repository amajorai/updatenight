"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import type { FileCellState } from "@updatenight/ui/hooks/data-grid/use-file-cell";
import { getDropzoneDescription } from "@updatenight/ui/lib/data-grid/files";
import { getFileIcon } from "@updatenight/ui/lib/data-grid/icons";
import type { FileCellData } from "@updatenight/ui/lib/data-grid/types";
import { formatFileSize } from "@updatenight/ui/lib/data-grid/values";
import { Upload, X } from "lucide-react";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";

/** The file cell's editor: a dropzone, the hidden file input and the file list. */
export function FileCellEditor({ fileCell }: { fileCell: FileCellState }) {
	const {
		clearAll,
		dropzoneDropTarget,
		dropzoneRef,
		error,
		fileInputRef,
		files,
		isDragging,
		isPending,
		onDropzoneKeyDown,
		onFileInputChange,
		openFilePicker,
		options,
	} = fileCell;
	const labelId = React.useId();
	const descriptionId = React.useId();

	return (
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
				onClick={openFilePicker}
				onKeyDown={onDropzoneKeyDown}
				ref={dropzoneRef}
				role="region"
				tabIndex={isDragging || isPending ? -1 : 0}
				{...dropzoneDropTarget}
			>
				<Upload className="size-8 text-muted-foreground" />
				<div className="text-center text-sm">
					<p className="font-medium">
						{isDragging ? "Drop files here" : "Drag files here"}
					</p>
					<p className="text-muted-foreground text-xs">or click to browse</p>
				</div>
				<p className="text-muted-foreground text-xs" id={descriptionId}>
					{getDropzoneDescription(options.maxFileSize, options.maxFiles)}
				</p>
			</div>
			<Input
				accept={options.accept}
				aria-describedby={descriptionId}
				aria-labelledby={labelId}
				className="sr-only"
				multiple={options.multiple}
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
						{files.map((file) => (
							<FileListItem file={file} fileCell={fileCell} key={file.id} />
						))}
					</div>
				</div>
			)}
		</div>
	);
}

function FileListItem({
	file,
	fileCell,
}: {
	file: FileCellData;
	fileCell: FileCellState;
}) {
	const { deletingFiles, isPending, removeFile, uploadingFiles } = fileCell;
	const FileIcon = getFileIcon(file.type);
	const isFileUploading = uploadingFiles.has(file.id);
	const isFileDeleting = deletingFiles.has(file.id);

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
			data-pending={isFileUploading || isFileDeleting ? "" : undefined}
		>
			{FileIcon && (
				<FileIcon className="size-4 shrink-0 text-muted-foreground" />
			)}
			<div className="flex-1 overflow-hidden">
				<p className="truncate text-sm">{file.name}</p>
				<p className="text-muted-foreground text-xs">{fileStatus}</p>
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
}
