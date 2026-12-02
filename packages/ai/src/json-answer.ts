const CODE_FENCE_START_RE = /^```(?:json)?\s*\n?/;
const CODE_FENCE_END_RE = /\n?```\s*$/;
const JSON_START_RE = /[{[]/;

/** Added to the prompt of every structured answer, whatever the backend. */
export const JSON_ONLY_INSTRUCTION =
	"IMPORTANT: Respond with ONLY valid JSON. No markdown code fences, no explanation text, just raw JSON.";

function stripCodeFences(text: string): string {
	return text
		.trim()
		.replace(CODE_FENCE_START_RE, "")
		.replace(CODE_FENCE_END_RE, "")
		.trim();
}

/**
 * Pulls the JSON value out of a model answer: tolerates code fences and a
 * sentence before or after the value.
 */
export function parseJsonAnswer(text: string): unknown {
	const stripped = stripCodeFences(text);
	try {
		return JSON.parse(stripped);
	} catch {
		const start = stripped.search(JSON_START_RE);
		const end = Math.max(stripped.lastIndexOf("}"), stripped.lastIndexOf("]"));
		if (start >= 0 && end > start) {
			return JSON.parse(stripped.slice(start, end + 1));
		}
		throw new Error("AI answer was not valid JSON");
	}
}
