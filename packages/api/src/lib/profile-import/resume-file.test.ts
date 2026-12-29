import { describe, expect, it } from "bun:test";
import { ResumeFileError, resumeText } from "./resume-file.ts";

const encode = (text: string) => new TextEncoder().encode(text);

/** A real one-page PDF with one line of text. */
function pdfWith(line: string): Uint8Array {
	const stream = `BT /F1 24 Tf 72 720 Td (${line}) Tj ET`;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	];
	let file = "%PDF-1.4\n";
	const offsets: number[] = [];
	for (const [index, object] of objects.entries()) {
		offsets.push(file.length);
		file += `${index + 1} 0 obj\n${object}\nendobj\n`;
	}
	const table = file.length;
	file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) {
		file += `${String(offset).padStart(10, "0")} 00000 n \n`;
	}
	file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
	return encode(file);
}

async function refusal(bytes: Uint8Array): Promise<number> {
	try {
		await resumeText(bytes);
	} catch (error) {
		if (error instanceof ResumeFileError) {
			return error.status;
		}
		throw error;
	}
	return 200;
}

describe("resumeText", () => {
	it("reads a plain text file", async () => {
		expect(await resumeText(encode("Ada\nEngineer"))).toBe("Ada\nEngineer");
	});

	it("refuses other files, whatever they are called", async () => {
		expect(await refusal(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0]))).toBe(
			415
		);
		expect(await refusal(new Uint8Array([0x41, 0xff, 0xfe]))).toBe(415);
	});

	it("says when there is no text", async () => {
		expect(await refusal(encode(" \n "))).toBe(422);
	});

	it("reads a PDF in a process of its own", async () => {
		expect(await resumeText(pdfWith("Ada Lovelace"))).toContain("Ada Lovelace");
	}, 15_000);

	it("refuses a broken PDF without failing the server", async () => {
		expect(await refusal(encode("%PDF-1.4\nnothing here"))).toBe(422);
	}, 15_000);

	it("reads only a few PDFs at one time", async () => {
		const answers = await Promise.all(
			[1, 2, 3].map(() => refusal(encode("%PDF-1.4\nnothing here")))
		);
		expect(answers.sort()).toEqual([422, 422, 503]);
	}, 20_000);
});
