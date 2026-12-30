/** The longest text the API takes in every search. */
export const MAX_SEARCH_WORDS = 200;

/**
 * The search words of a page address. A link can carry the same name twice,
 * which arrives as a list: then the first one counts.
 */
export function searchWords(param: string | string[] | undefined): string {
	const value = Array.isArray(param) ? param[0] : param;
	return (value ?? "").trim().slice(0, MAX_SEARCH_WORDS).trim();
}
