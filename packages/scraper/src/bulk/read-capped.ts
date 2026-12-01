import type { IncomingMessage } from "node:http";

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
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}
