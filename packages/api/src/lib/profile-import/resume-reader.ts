import { stdin, stdout, write } from "bun";
import {
	MAX_PDF_PAGES,
	MAX_RESUME_TEXT,
	UNREADABLE_PDF,
} from "./resume-limits.ts";

/**
 * The whole job of the resume reader process (apps/server/src/resume-reader.ts):
 * one PDF in on stdin, its text out on stdout. It runs apart from the server
 * because a PDF is a program of sorts: a bad one can take all the time and
 * memory it gets, and the server can only stop that by ending a process.
 * It writes no file and no log line, and says nothing about why it failed.
 */
export async function runResumeReader(): Promise<number> {
	try {
		const bytes = new Uint8Array(await stdin.arrayBuffer());
		await write(stdout, await pdfText(bytes));
		return 0;
	} catch {
		return UNREADABLE_PDF;
	}
}

async function pdfText(bytes: Uint8Array): Promise<string> {
	const { getDocumentProxy } = await import("unpdf");
	const pdf = await getDocumentProxy(bytes, {
		disableFontFace: true,
		useWasm: false,
		verbosity: 0,
	});
	let text = "";
	const pages = Math.min(pdf.numPages, MAX_PDF_PAGES);
	for (let number = 1; number <= pages; number++) {
		const page = await pdf.getPage(number);
		const { items } = await page.getTextContent();
		for (const item of items) {
			if ("str" in item) {
				text += item.hasEOL ? `${item.str}\n` : item.str;
			}
		}
		text += "\n";
		if (text.length >= MAX_RESUME_TEXT) {
			break;
		}
	}
	return text.slice(0, MAX_RESUME_TEXT);
}
