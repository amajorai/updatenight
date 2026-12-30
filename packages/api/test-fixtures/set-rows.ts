/**
 * Replaces the rows of a stand-in in place. A test cannot assign to an array
 * it imports from a shared fixture.
 */
export function setRows<T>(rows: T[], next: T[]): void {
	rows.splice(0, rows.length, ...next);
}
