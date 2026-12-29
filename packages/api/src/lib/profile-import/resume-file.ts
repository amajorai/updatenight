import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "bun";
import { MAX_RESUME_TEXT } from "./resume-limits.ts";

/**
 * The text of a resume file, held in memory only: it is never written to
 * disk, stored or logged. A PDF is read by a process of its own that starts
 * without our settings, and that is ended when it goes over its limits.
 */

const READ_TIMEOUT_MS = 8000;
const MAX_MEMORY_BYTES = 512 * 1024 * 1024;
const MEMORY_CHECK_MS = 100;
const PAGE_BYTES = 4096;
/** PDF readers at one time, so a rush can not take the server's memory. */
const MAX_READERS = 2;

const PDF_MARK = "%PDF-";
/** The only control characters a text file has: tab, line and page breaks. */
const TEXT_CONTROLS = new Set([9, 10, 12, 13]);
const FIRST_PRINTED = 32;

export class ResumeFileError extends Error {
	readonly status: 415 | 422 | 503;
	constructor(status: 415 | 422 | 503, message: string) {
		super(message);
		this.name = "ResumeFileError";
		this.status = status;
	}
}

const WRONG_KIND = "Use a PDF or a plain text file.";
const NO_TEXT =
	"We found no text in this file. A scanned resume is only a picture, so it can not be read.";
const UNREADABLE =
	"We could not read this PDF. Save it again without a password, or send it as a text file.";

let readers = 0;

/** The kind of file by its bytes: the name and type sent with it prove nothing. */
function isPdf(bytes: Uint8Array): boolean {
	return (
		new TextDecoder("latin1").decode(bytes.subarray(0, PDF_MARK.length)) ===
		PDF_MARK
	);
}

function isBinary(bytes: Uint8Array): boolean {
	return bytes.some((byte) => byte < FIRST_PRINTED && !TEXT_CONTROLS.has(byte));
}

function textFile(bytes: Uint8Array): string {
	if (isBinary(bytes)) {
		throw new ResumeFileError(415, WRONG_KIND);
	}
	try {
		return new TextDecoder("utf-8", { fatal: true })
			.decode(bytes)
			.slice(0, MAX_RESUME_TEXT);
	} catch {
		throw new ResumeFileError(415, WRONG_KIND);
	}
}

/**
 * The reader's own file: beside the server bundle in production, the source
 * of that entry in development and tests.
 */
function readerPath(): string {
	const here = fileURLToPath(import.meta.url);
	return here.endsWith(".ts")
		? join(dirname(here), "../../../../../apps/server/src/resume-reader.ts")
		: join(dirname(here), "resume-reader.mjs");
}

/** Memory a process holds now, or 0 where the system does not tell. */
async function memoryOf(pid: number): Promise<number> {
	try {
		const pages = (await readFile(`/proc/${pid}/statm`, "utf8")).split(" ")[1];
		return Number(pages) * PAGE_BYTES || 0;
	} catch {
		return 0;
	}
}

async function readPdf(bytes: Uint8Array): Promise<string> {
	const path = readerPath();
	const reader = spawn([process.execPath, "--no-install", path], {
		// Its own folder, so no .env file of the server is read.
		cwd: dirname(path),
		env: {},
		killSignal: "SIGKILL",
		maxBuffer: MAX_RESUME_TEXT * 4,
		stderr: "ignore",
		stdin: bytes,
		stdout: "pipe",
		timeout: READ_TIMEOUT_MS,
	});
	const watch = setInterval(async () => {
		if ((await memoryOf(reader.pid)) > MAX_MEMORY_BYTES) {
			reader.kill("SIGKILL");
		}
	}, MEMORY_CHECK_MS);
	try {
		const [text, code] = await Promise.all([
			new Response(reader.stdout).text(),
			reader.exited,
		]);
		if (code !== 0) {
			throw new ResumeFileError(422, UNREADABLE);
		}
		return text.slice(0, MAX_RESUME_TEXT);
	} finally {
		clearInterval(watch);
	}
}

export async function resumeText(bytes: Uint8Array): Promise<string> {
	let text: string;
	if (isPdf(bytes)) {
		if (readers >= MAX_READERS) {
			throw new ResumeFileError(
				503,
				"Other resumes are being read. Try again in a few seconds."
			);
		}
		readers++;
		try {
			text = await readPdf(bytes);
		} finally {
			readers--;
		}
	} else {
		text = textFile(bytes);
	}
	if (!text.trim()) {
		throw new ResumeFileError(422, NO_TEXT);
	}
	return text;
}
