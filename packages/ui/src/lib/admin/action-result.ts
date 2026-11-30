/** What an admin write returns when it reports failure instead of throwing. */
export interface AdminActionResult {
	error?: string;
	ok: boolean;
}

/** "1 user", "3 users". */
export function countLabel(count: number, noun: string): string {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error ? error.message : fallback;
}

/**
 * Runs a one-row write for every id, for apps that have no bulk endpoint, and
 * reports the first failure as an AdminActionResult.
 */
export async function runForEachId(
	ids: string[],
	write: (id: string) => Promise<unknown>,
	fallback: string
): Promise<AdminActionResult> {
	try {
		await Promise.all(ids.map(write));
		return { ok: true };
	} catch (error) {
		return { ok: false, error: errorMessage(error, fallback) };
	}
}
