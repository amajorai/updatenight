import type {
	CellOpts,
	FileCellData,
} from "@updatenight/ui/lib/data-grid/types";

const UNSAFE_URL_PROTOCOL_REGEX = /^(javascript|data|vbscript|file):/i;

export function getUrlHref(urlString: string): string {
	if (!urlString || urlString.trim() === "") {
		return "";
	}

	const trimmed = urlString.trim();

	if (UNSAFE_URL_PROTOCOL_REGEX.test(trimmed)) {
		return "";
	}

	if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
		return trimmed;
	}

	return `http://${trimmed}`;
}

export function parseLocalDate(dateStr: unknown): Date | null {
	if (!dateStr) {
		return null;
	}
	if (dateStr instanceof Date) {
		return dateStr;
	}
	if (typeof dateStr !== "string") {
		return null;
	}
	const [year, month, day] = dateStr.split("-").map(Number);
	if (!(year && month && day)) {
		return null;
	}
	const date = new Date(year, month - 1, day);
	if (
		date.getFullYear() !== year ||
		date.getMonth() !== month - 1 ||
		date.getDate() !== day
	) {
		return null;
	}
	return date;
}

export function formatDateToString(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function formatDateForDisplay(dateStr: unknown): string {
	if (!dateStr) {
		return "";
	}
	const date = parseLocalDate(dateStr);
	if (!date) {
		return typeof dateStr === "string" ? dateStr : "";
	}
	return date.toLocaleDateString();
}

export function formatFileSize(bytes: number): string {
	if (bytes <= 0 || !Number.isFinite(bytes)) {
		return "0 B";
	}
	const k = 1024;
	const sizes = ["B", "KB", "MB", "GB"];
	const i = Math.min(
		sizes.length - 1,
		Math.floor(Math.log(bytes) / Math.log(k))
	);
	return `${Number.parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`;
}

export function getIsFileCellData(item: unknown): item is FileCellData {
	return (
		!!item &&
		typeof item === "object" &&
		"id" in item &&
		"name" in item &&
		"size" in item &&
		"type" in item
	);
}

export function matchSelectOption(
	value: string,
	options: { value: string; label: string }[]
): string | undefined {
	return options.find(
		(o) =>
			o.value === value ||
			o.value.toLowerCase() === value.toLowerCase() ||
			o.label.toLowerCase() === value.toLowerCase()
	)?.value;
}

export function getEmptyCellValue(
	variant: CellOpts["variant"] | undefined
): unknown {
	if (variant === "multi-select" || variant === "file") {
		return [];
	}
	if (variant === "number" || variant === "date") {
		return null;
	}
	if (variant === "checkbox") {
		return false;
	}
	return "";
}
