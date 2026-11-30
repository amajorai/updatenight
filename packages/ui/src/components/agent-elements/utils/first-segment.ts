/**
 * The part of `text` before the first `separator`, or all of `text` when the
 * separator does not occur. `split` always yields at least one part; the
 * fallback only satisfies the index check.
 */
export function firstSegment(text: string, separator: string | RegExp): string {
	return text.split(separator)[0] ?? text;
}
