import type {
	CellOpts,
	FileCellData,
} from "@updatenight/ui/lib/data-grid/types";
import { formatFileSize } from "@updatenight/ui/lib/data-grid/values";

const DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024;
const DEFAULT_MAX_FILES = 10;
const REJECTED_NAME_LENGTH = 20;

export interface FileCellOptions {
	accept: string | undefined;
	acceptedTypes: string[] | null;
	maxFileSize: number;
	maxFiles: number;
	multiple: boolean;
}

/** The file cell's limits from the column's cell options, with defaults. */
export function getFileCellOptions(
	cellOpts: CellOpts | undefined
): FileCellOptions {
	const fileCellOpts = cellOpts?.variant === "file" ? cellOpts : null;
	const accept = fileCellOpts?.accept;
	return {
		accept,
		acceptedTypes: accept ? accept.split(",").map((type) => type.trim()) : null,
		maxFileSize: fileCellOpts?.maxFileSize ?? DEFAULT_MAX_FILE_SIZE,
		maxFiles: fileCellOpts?.maxFiles ?? DEFAULT_MAX_FILES,
		multiple: fileCellOpts?.multiple ?? false,
	};
}

/** Why a file is refused (too large or not an accepted type), or null. */
export function getFileRejection(
	file: File,
	{
		acceptedTypes,
		maxFileSize,
	}: Pick<FileCellOptions, "acceptedTypes" | "maxFileSize">
): string | null {
	if (maxFileSize && file.size > maxFileSize) {
		return `File size exceeds ${formatFileSize(maxFileSize)}`;
	}
	if (!acceptedTypes) {
		return null;
	}
	const fileExtension = `.${file.name.split(".").pop()}`.toLowerCase();
	const isAccepted = acceptedTypes.some((type) => {
		if (type.endsWith("/*")) {
			return file.type.startsWith(`${type.slice(0, -2)}/`);
		}
		if (type.startsWith(".")) {
			return fileExtension === type.toLowerCase();
		}
		return file.type === type;
	});
	return isAccepted ? null : "File type not accepted";
}

/** Toast description for refused files: the first name, and how many more. */
export function getRejectionDescription(
	firstName: string,
	rejectedCount: number
): string {
	const name =
		firstName.length > REJECTED_NAME_LENGTH
			? `${firstName.slice(0, REJECTED_NAME_LENGTH)}...`
			: firstName;
	return rejectedCount === 1
		? `"${name}" has been rejected`
		: `"${name}" and ${rejectedCount - 1} more rejected`;
}

/** Hint under the dropzone: the size and count limits. */
export function getDropzoneDescription(
	maxFileSize: number,
	maxFiles: number
): string {
	if (maxFileSize) {
		return `Max size: ${formatFileSize(maxFileSize)}${maxFiles ? ` • Max ${maxFiles} files` : ""}`;
	}
	if (maxFiles) {
		return `Max ${maxFiles} files`;
	}
	return "Select files to upload";
}

/** Cell data for a picked file; `withUrl` gives it a local blob URL. */
export function toFileCellData(
	file: File,
	withUrl: boolean,
	id: string = crypto.randomUUID()
): FileCellData {
	return {
		id,
		name: file.name,
		size: file.size,
		type: file.type,
		url: withUrl ? URL.createObjectURL(file) : undefined,
	};
}

/**
 * Frees the local blob URLs of files that leave the cell. URLs still used by
 * `kept` (the value that replaces them) stay valid.
 */
export function revokeFileUrls(
	files: FileCellData[],
	kept: FileCellData[] = []
): void {
	const keptUrls = new Set(kept.map((file) => file.url));
	for (const file of files) {
		if (file.url?.startsWith("blob:") && !keptUrls.has(file.url)) {
			URL.revokeObjectURL(file.url);
		}
	}
}
