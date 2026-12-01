import type { CellOpts } from "@updatenight/ui/lib/data-grid/types";
import {
	BaselineIcon,
	CalendarIcon,
	CheckSquareIcon,
	File,
	FileArchive,
	FileAudio,
	FileIcon,
	FileImage,
	FileSpreadsheet,
	FileText,
	FileVideo,
	HashIcon,
	LinkIcon,
	ListChecksIcon,
	ListIcon,
	Presentation,
	TextInitialIcon,
} from "lucide-react";
import type * as React from "react";

export function getColumnVariant(variant?: CellOpts["variant"]): {
	icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
	label: string;
} | null {
	switch (variant) {
		case "short-text":
			return { label: "Short text", icon: BaselineIcon };
		case "long-text":
			return { label: "Long text", icon: TextInitialIcon };
		case "number":
			return { label: "Number", icon: HashIcon };
		case "url":
			return { label: "URL", icon: LinkIcon };
		case "checkbox":
			return { label: "Checkbox", icon: CheckSquareIcon };
		case "select":
			return { label: "Select", icon: ListIcon };
		case "multi-select":
			return { label: "Multi-select", icon: ListChecksIcon };
		case "date":
			return { label: "Date", icon: CalendarIcon };
		case "file":
			return { label: "File", icon: FileIcon };
		default:
			return null;
	}
}

export function getFileIcon(
	type: string
): React.ComponentType<React.SVGProps<SVGSVGElement>> {
	if (type.startsWith("image/")) {
		return FileImage;
	}
	if (type.startsWith("video/")) {
		return FileVideo;
	}
	if (type.startsWith("audio/")) {
		return FileAudio;
	}
	if (type.includes("pdf")) {
		return FileText;
	}
	if (type.includes("zip") || type.includes("rar")) {
		return FileArchive;
	}
	if (
		type.includes("word") ||
		type.includes("document") ||
		type.includes("doc")
	) {
		return FileText;
	}
	if (
		type.includes("sheet") ||
		type.includes("excel") ||
		type.includes("xls")
	) {
		return FileSpreadsheet;
	}
	if (
		type.includes("presentation") ||
		type.includes("powerpoint") ||
		type.includes("ppt")
	) {
		return Presentation;
	}
	return File;
}
