"use client";

import { downloadFile, fileNameOf } from "@/src/lib/download-file";
import { DownloadButton, type DownloadButtonProps } from "./download-button";

/**
 * The site's download button for one file. Same-origin files fill with real
 * progress as they stream in; others start the browser's own download.
 */
export function FileDownloadButton({
	filename,
	href,
	label,
	busyLabel,
	sizeBytes,
	...props
}: Omit<DownloadButtonProps, "labels" | "onDownload"> & {
	/** Shown while it works; "Downloading" when left out. */
	busyLabel?: string;
	filename?: string;
	href: string;
	/** The idle label, such as "Download the kit" or "SVG". */
	label: string;
	/** The real size in bytes, when known, so progress needs no header. */
	sizeBytes?: number;
}) {
	return (
		<DownloadButton
			labels={{ download: label, downloading: busyLabel ?? "Downloading" }}
			onDownload={(report) =>
				downloadFile(
					{
						filename: filename ?? fileNameOf(href),
						size: sizeBytes,
						url: href,
					},
					report
				)
			}
			{...props}
		/>
	);
}
