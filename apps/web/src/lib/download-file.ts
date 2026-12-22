import type { DownloadOutcome } from "@/src/components/download-button/download-button";

/** Files over this are handed to the browser instead of read by the page. */
export const STREAM_LIMIT_BYTES = 200 * 1024 * 1024;

// The object URL must outlive the click: some browsers read it a little later.
const REVOKE_AFTER_MS = 60_000;

export interface DownloadFileOptions {
	/** The name the file is saved under. */
	filename: string;
	/** The file's size in bytes when it is known ahead, as it is for the brand kit. */
	size?: number;
	url: string;
}

function clickLink(href: string, filename: string) {
	const link = document.createElement("a");
	link.href = href;
	link.download = filename;
	link.rel = "noopener";
	link.style.display = "none";
	document.body.append(link);
	link.click();
	link.remove();
}

/** Hands the file to the browser's own download. */
export function startNativeDownload(url: string, filename: string) {
	clickLink(url, filename);
}

/** Saves what the page already holds as a file. */
export function saveBlob(blob: Blob, filename: string) {
	const href = URL.createObjectURL(blob);
	clickLink(href, filename);
	setTimeout(() => URL.revokeObjectURL(href), REVOKE_AFTER_MS);
}

/**
 * The body's size from its headers. A compressed body reports the
 * compressed size while the stream gives the unpacked bytes, so it counts
 * as unknown.
 */
function sizeFromHeaders(response: Response): number | undefined {
	const encoding = response.headers.get("content-encoding");
	if (encoding && encoding !== "identity") {
		return;
	}
	const length = Number(response.headers.get("content-length"));
	return Number.isFinite(length) && length > 0 ? length : undefined;
}

function isSameOrigin(url: string): boolean {
	return new URL(url, window.location.href).origin === window.location.origin;
}

async function readAll(
	body: ReadableStream<Uint8Array>,
	total: number | undefined,
	report: (progress: number) => void
): Promise<Uint8Array[]> {
	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let received = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) {
			return chunks;
		}
		chunks.push(value);
		received += value.byteLength;
		if (total) {
			report(Math.min(1, received / total));
		}
	}
}

/**
 * Downloads a file with real progress where the page can read it: a
 * same-origin file up to STREAM_LIMIT_BYTES is fetched as a stream, each
 * chunk reported as a share of the real size, then saved. Anything else
 * (another origin, a big file, a failed fetch) goes to the browser's own
 * download, which shows no progress here, so it resolves "started".
 */
export async function downloadFile(
	{ filename, size, url }: DownloadFileOptions,
	report: (progress: number) => void
): Promise<DownloadOutcome> {
	const native = (): DownloadOutcome => {
		startNativeDownload(url, filename);
		return "started";
	};
	if (
		!isSameOrigin(url) ||
		(size !== undefined && size > STREAM_LIMIT_BYTES) ||
		typeof ReadableStream === "undefined"
	) {
		return native();
	}
	try {
		const response = await fetch(url, { credentials: "same-origin" });
		if (!(response.ok && response.body)) {
			return native();
		}
		const total = size ?? sizeFromHeaders(response);
		if (total !== undefined && total > STREAM_LIMIT_BYTES) {
			await response.body.cancel();
			return native();
		}
		const chunks = await readAll(response.body, total, report);
		const type =
			response.headers.get("content-type") ?? "application/octet-stream";
		saveBlob(new Blob(chunks as BlobPart[], { type }), filename);
		return "saved";
	} catch {
		return native();
	}
}

/** The last part of a path, such as "update-night-banner.jpg". */
export function fileNameOf(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}
