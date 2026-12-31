import type { IncomingMessage } from "node:http";

const PART_START_RE = /^bytes (\d+)-/i;

/**
 * Reads a response body of at most `maxBytes`. A larger declared length is
 * refused before reading, and reading stops as soon as the body grows past
 * the cap; both close the response and throw the error `tooLarge` makes.
 * The bytes come back in one fresh array of their own.
 */
export async function readCapped(
	response: IncomingMessage,
	maxBytes: number,
	tooLarge: () => Error
): Promise<Uint8Array> {
	const declared = Number(response.headers["content-length"]);
	if (Number.isFinite(declared) && declared > maxBytes) {
		response.destroy();
		throw tooLarge();
	}
	const chunks: Uint8Array[] = [];
	let total = 0;
	for await (const chunk of response) {
		const bytes = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
		total += bytes.byteLength;
		if (total > maxBytes) {
			response.destroy();
			throw tooLarge();
		}
		chunks.push(bytes);
	}
	return joined(chunks, total);
}

function joined(chunks: Uint8Array[], total: number): Uint8Array {
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

/**
 * Reads the answer to a request for `length` bytes from `start`, and closes it
 * there. A server that sends the whole file instead is good for its start
 * only: undefined for a later part, and never more than `length` bytes read.
 */
export async function readPart(
	response: IncomingMessage,
	start: number,
	length: number
): Promise<Uint8Array | undefined> {
	const from =
		response.statusCode === 206
			? Number(PART_START_RE.exec(response.headers["content-range"] ?? "")?.[1])
			: 0;
	if (from !== start) {
		response.destroy();
		return;
	}
	const chunks: Uint8Array[] = [];
	let total = 0;
	for await (const chunk of response) {
		const all = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
		const bytes = all.subarray(0, length - total);
		chunks.push(bytes);
		total += bytes.byteLength;
		if (total >= length) {
			break;
		}
	}
	response.destroy();
	return joined(chunks, total);
}
