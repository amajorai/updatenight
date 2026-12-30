/**
 * The rows without repeats, first one kept. Rows can move between two pages
 * of a list while a person reads, and then come twice.
 */
export function uniqueBy<T>(
	rows: readonly T[],
	keyOf: (row: T) => string,
): T[] {
	const seen = new Set<string>();
	return rows.filter((row) => {
		const key = keyOf(row);
		if (seen.has(key)) {
			return false;
		}
		seen.add(key);
		return true;
	});
}
