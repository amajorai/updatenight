// The made-up resume files of feature-imports.scenes.mjs.

const LINES = [
	"Nina Harbour",
	"Software Engineer",
	"Lisbon, Portugal",
	"nina@example.com",
	"Summary",
	"Summary words of a made-up person who reads long logs at night.",
	"Skills",
	"TypeScript, Rust, MongoDB",
	"Experience",
	"Made-up Harbour Works, 2020 - 2024",
];

export const RESUME = LINES.join("\n");

/** A real one-page PDF with a line of text for each of the lines. */
function pdfWith(lines) {
	const text = lines.map((line) => `(${line}) Tj T*`).join(" ");
	const stream = `BT /F1 12 Tf 18 TL 72 720 Td ${text} ET`;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	];
	let file = "%PDF-1.4\n";
	const offsets = [];
	for (const [index, object] of objects.entries()) {
		offsets.push(file.length);
		file += `${index + 1} 0 obj\n${object}\nendobj\n`;
	}
	const table = file.length;
	file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) {
		file += `${String(offset).padStart(10, "0")} 00000 n \n`;
	}
	return `${file}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
}

const file = (name, mimeType, content) => ({
	buffer: Buffer.from(content),
	mimeType,
	name,
});

export const resumePdf = file("resume.pdf", "application/pdf", pdfWith(LINES));
export const TOO_LARGE = file(
	"long.txt",
	"text/plain",
	"a long line\n".repeat(400_000)
);
export const kinds = {
	brokenPdf: file("scan.pdf", "application/pdf", "%PDF-1.4\nnothing here"),
	picture: file("me.png", "image/png", [0x89, 0x50, 0x4e, 0x47, 0]),
	text: (words) => file("resume.txt", "text/plain", words),
};
