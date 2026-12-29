export type FeedFetch = (url: string, init: RequestInit) => Promise<Response>;

export const plainFetch: FeedFetch = (url, init) => fetch(url, init);

/**
 * The body of an answer as text, or null when it is longer than `maxBytes`.
 * It stops reading at the limit, whatever length the answer claims.
 */
export async function readLimited(
	response: Response,
	maxBytes: number
): Promise<string | null> {
	if (!response.body) {
		return "";
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let size = 0;
	let text = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) {
			return text + decoder.decode();
		}
		size += value.byteLength;
		if (size > maxBytes) {
			await reader.cancel();
			return null;
		}
		text += decoder.decode(value, { stream: true });
	}
}

/** The body as JSON, or null when it is too long or not JSON. */
export async function readJson(
	response: Response,
	maxBytes: number
): Promise<unknown> {
	const text = await readLimited(response, maxBytes);
	if (text === null) {
		return null;
	}
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/** A short reason for a request that got no answer. */
export function failureOf(error: unknown): string {
	return error instanceof Error ? error.name : "no answer";
}
