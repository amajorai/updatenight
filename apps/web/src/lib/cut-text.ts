/**
 * The first `end` characters of a text, never half of an emoji. An emoji is
 * two characters to JavaScript, and `encodeURIComponent` throws on one half.
 */
export function cutText(text: string, end: number): string {
	const last = text.charCodeAt(end - 1);
	const half = end < text.length && last >= 0xd8_00 && last <= 0xdb_ff;
	return text.slice(0, half ? end - 1 : end);
}
