"use client";

import {
	useCellDraft,
	useCellEditing,
	useEditingSession,
	useEditingStart,
} from "@updatenight/ui/hooks/data-grid/use-cell-editing";
import { isPointerOutside } from "@updatenight/ui/lib/data-grid/dom";
import {
	type FileCellOptions,
	getFileCellOptions,
	getFileRejection,
	getRejectionDescription,
	revokeFileUrls,
	toFileCellData,
} from "@updatenight/ui/lib/data-grid/files";
import type {
	DataGridCellProps,
	FileCellData,
} from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: React namespace used extensively for types
import * as React from "react";
import { toast } from "sonner";

const ERROR_FLASH_MS = 2000;

function withoutId(ids: Set<string>, id: string): Set<string> {
	const next = new Set(ids);
	next.delete(id);
	return next;
}

/** Splits picked files into the ones the cell takes and the refused ones with the reason. */
function sortPickedFiles(newFiles: File[], options: FileCellOptions) {
	const rejected: Array<{ name: string; reason: string }> = [];
	const accepted: File[] = [];
	for (const file of newFiles) {
		const reason = getFileRejection(file, options);
		if (reason) {
			rejected.push({ name: file.name, reason });
		} else {
			accepted.push(file);
		}
	}
	return { accepted, rejected };
}

type UploadFiles = (params: {
	files: File[];
	rowIndex: number;
	columnId: string;
}) => Promise<FileCellData[]>;

/**
 * Uploads the accepted files with the grid's upload handler, or keeps them as
 * local blob URLs when there is none. Null when the upload failed (a toast
 * says why).
 */
async function uploadAcceptedFiles({
	accepted,
	columnId,
	onFilesUpload,
	rowIndex,
	tempFiles,
}: {
	accepted: File[];
	columnId: string;
	onFilesUpload: UploadFiles | undefined;
	rowIndex: number;
	tempFiles: FileCellData[];
}): Promise<FileCellData[] | null> {
	if (!onFilesUpload) {
		return accepted.map((file, index) =>
			toFileCellData(file, true, tempFiles[index]?.id)
		);
	}
	try {
		return await onFilesUpload({ files: accepted, rowIndex, columnId });
	} catch (uploadError) {
		const count = accepted.length;
		toast.error(
			uploadError instanceof Error
				? uploadError.message
				: `Failed to upload ${count} file${count === 1 ? "" : "s"}`
		);
		return null;
	}
}

/** The files with each uploading entry replaced by its uploaded file; entries without a URL are dropped. */
function replaceUploadingFiles(
	files: FileCellData[],
	uploadingIds: Set<string>,
	uploadedFiles: FileCellData[]
): FileCellData[] {
	return files
		.map((file) =>
			uploadingIds.has(file.id)
				? (uploadedFiles.find((uploaded) => uploaded.name === file.name) ??
					file)
				: file
		)
		.filter((file) => file.url !== undefined);
}

/** Drag and drop handlers for one drop area (the cell, or the editor's dropzone). */
function getDropTargetHandlers(
	setActive: (active: boolean) => void,
	onFiles: (files: File[]) => void,
	{ filesOnly }: { filesOnly: boolean }
) {
	const stop = (event: React.DragEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	return {
		onDragEnter: (event: React.DragEvent) => {
			stop(event);
			if (!filesOnly || event.dataTransfer.types.includes("Files")) {
				setActive(true);
			}
		},
		onDragLeave: (event: React.DragEvent) => {
			stop(event);
			if (isPointerOutside(event)) {
				setActive(false);
			}
		},
		onDragOver: stop,
		onDrop: (event: React.DragEvent) => {
			stop(event);
			setActive(false);
			const droppedFiles = Array.from(event.dataTransfer.files);
			if (droppedFiles.length > 0) {
				onFiles(droppedFiles);
			}
		},
	};
}

/**
 * State and actions of the file cell: the files, uploads and deletes in
 * flight, the error shown in the editor, drag state, and the editing keys
 * (Space opens the file picker while editing).
 */
export function useFileCell<TData>(props: DataGridCellProps<TData>) {
	const { cell, columnId, isEditing, readOnly, rowIndex, tableMeta } = props;
	const cellValue = React.useMemo(
		() => (cell.getValue() as FileCellData[]) ?? [],
		[cell]
	);
	const cellOpts = cell.column.columnDef.meta?.cell;
	const options = React.useMemo(() => getFileCellOptions(cellOpts), [cellOpts]);

	const [error, setError] = React.useState<string | null>(null);
	const [files, setFiles] = useCellDraft(
		cellValue,
		(source) => source,
		(source, replacedFiles) => {
			revokeFileUrls(replacedFiles, source);
			setError(null);
		}
	);
	const [uploadingFiles, setUploadingFiles] = React.useState<Set<string>>(
		() => new Set()
	);
	const [deletingFiles, setDeletingFiles] = React.useState<Set<string>>(
		() => new Set()
	);
	const [isDraggingOver, setIsDraggingOver] = React.useState(false);
	const [isDragging, setIsDragging] = React.useState(false);
	const isPending = uploadingFiles.size > 0 || deletingFiles.size > 0;

	const containerRef = React.useRef<HTMLDivElement>(null);
	const fileInputRef = React.useRef<HTMLInputElement>(null);
	const dropzoneRef = React.useRef<HTMLDivElement>(null);

	useEditingSession(isEditing, rowIndex, columnId, () => setError(null));

	const openFilePicker = React.useCallback(() => {
		fileInputRef.current?.click();
	}, []);

	const { onOpenChange, onWrapperKeyDown, saveValue, stopEditing } =
		useCellEditing(props, {
			onCancel: () => {
				setFiles(cellValue);
				stopEditing();
			},
			onEditingKeyDown: (event) => {
				if (event.key === " ") {
					event.preventDefault();
					openFilePicker();
				}
			},
		});

	useEditingStart(isEditing, () => {
		queueMicrotask(() => {
			dropzoneRef.current?.focus();
		});
	});

	// Blob URLs are freed only when their file leaves the value (remove, clear,
	// or a new stored value without it), not on unmount: the saved value still
	// uses them when a virtualized row scrolls back into view.

	/** Shows an error in the editor and a toast, then clears the error. */
	const flashError = React.useCallback(
		(message: string, description?: string) => {
			setError(message);
			toast(message, description ? { description } : undefined);
			setTimeout(() => {
				setError(null);
			}, ERROR_FLASH_MS);
		},
		[]
	);

	const addFiles = React.useCallback(
		async (newFiles: File[]) => {
			if (readOnly || isPending) {
				return;
			}
			setError(null);

			if (
				options.maxFiles &&
				files.length + newFiles.length > options.maxFiles
			) {
				flashError(`Maximum ${options.maxFiles} files allowed`);
				return;
			}

			const { accepted, rejected } = sortPickedFiles(newFiles, options);
			const firstRejected = rejected[0];
			if (firstRejected) {
				flashError(
					firstRejected.reason,
					getRejectionDescription(firstRejected.name, rejected.length)
				);
			}
			if (accepted.length === 0) {
				return;
			}

			// Show the new files at once, marked as uploading
			const tempFiles = accepted.map((file) => toFileCellData(file, false));
			const filesWithTemp = [...files, ...tempFiles];
			const uploadingIds = new Set(tempFiles.map((file) => file.id));
			setFiles(filesWithTemp);
			setUploadingFiles(uploadingIds);

			const uploadedFiles = await uploadAcceptedFiles({
				accepted,
				columnId,
				onFilesUpload: tableMeta?.onFilesUpload,
				rowIndex,
				tempFiles,
			});
			if (!uploadedFiles) {
				setFiles((prev) => prev.filter((file) => !uploadingIds.has(file.id)));
				setUploadingFiles(new Set());
				return;
			}

			const finalFiles = replaceUploadingFiles(
				filesWithTemp,
				uploadingIds,
				uploadedFiles
			);
			setFiles(finalFiles);
			setUploadingFiles(new Set());
			saveValue(finalFiles);
		},
		[
			files,
			options,
			flashError,
			tableMeta,
			rowIndex,
			columnId,
			readOnly,
			isPending,
			setFiles,
			saveValue,
		]
	);

	const removeFile = React.useCallback(
		async (fileId: string) => {
			if (readOnly || isPending) {
				return;
			}
			setError(null);

			const fileToRemove = files.find((file) => file.id === fileId);
			if (!fileToRemove) {
				return;
			}

			setDeletingFiles((prev) => new Set(prev).add(fileId));

			if (tableMeta?.onFilesDelete) {
				try {
					await tableMeta.onFilesDelete({
						fileIds: [fileId],
						rowIndex,
						columnId,
					});
				} catch (deleteError) {
					toast.error(
						deleteError instanceof Error
							? deleteError.message
							: `Failed to delete ${fileToRemove.name}`
					);
					setDeletingFiles((prev) => withoutId(prev, fileId));
					return;
				}
			}

			revokeFileUrls([fileToRemove]);
			const updatedFiles = files.filter((file) => file.id !== fileId);
			setFiles(updatedFiles);
			setDeletingFiles((prev) => withoutId(prev, fileId));
			saveValue(updatedFiles);
		},
		[
			files,
			tableMeta,
			rowIndex,
			columnId,
			readOnly,
			isPending,
			setFiles,
			saveValue,
		]
	);

	const clearAll = React.useCallback(async () => {
		if (readOnly || isPending) {
			return;
		}
		setError(null);

		const fileIds = files.map((file) => file.id);
		setDeletingFiles(new Set(fileIds));

		if (tableMeta?.onFilesDelete && files.length > 0) {
			try {
				await tableMeta.onFilesDelete({ fileIds, rowIndex, columnId });
			} catch (deleteError) {
				toast.error(
					deleteError instanceof Error
						? deleteError.message
						: "Failed to delete files"
				);
				setDeletingFiles(new Set());
				return;
			}
		}

		revokeFileUrls(files);
		setFiles([]);
		setDeletingFiles(new Set());
		saveValue([]);
	}, [
		files,
		tableMeta,
		rowIndex,
		columnId,
		readOnly,
		isPending,
		setFiles,
		saveValue,
	]);

	const cellDropTarget = React.useMemo(
		() =>
			getDropTargetHandlers(setIsDraggingOver, addFiles, { filesOnly: true }),
		[addFiles]
	);

	const dropzoneDropTarget = React.useMemo(
		() => getDropTargetHandlers(setIsDragging, addFiles, { filesOnly: false }),
		[addFiles]
	);

	const onDropzoneKeyDown = React.useCallback(
		(event: React.KeyboardEvent<HTMLDivElement>) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				openFilePicker();
			}
		},
		[openFilePicker]
	);

	const onFileInputChange = React.useCallback(
		(event: React.ChangeEvent<HTMLInputElement>) => {
			addFiles(Array.from(event.target.files ?? []));
			event.target.value = "";
		},
		[addFiles]
	);

	return {
		cellDropTarget,
		clearAll,
		containerRef,
		deletingFiles,
		dropzoneDropTarget,
		dropzoneRef,
		error,
		fileInputRef,
		files,
		isDragging,
		isDraggingOver,
		isPending,
		onDropzoneKeyDown,
		onFileInputChange,
		onOpenChange,
		onWrapperKeyDown,
		openFilePicker,
		options,
		removeFile,
		uploadingFiles,
	};
}

export type FileCellState = ReturnType<typeof useFileCell>;
