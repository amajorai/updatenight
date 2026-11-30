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

function isRefusal(value: unknown): value is AdminActionResult {
	return (
		typeof value === "object" &&
		value !== null &&
		(value as Partial<AdminActionResult>).ok === false
	);
}

/**
 * Runs a one-row write for every id, for apps that have no bulk endpoint, and
 * reports the first failure as an AdminActionResult. A write fails by throwing
 * or by returning an AdminActionResult with ok false.
 */
export async function runForEachId(
	ids: string[],
	write: (id: string) => Promise<unknown>,
	fallback: string
): Promise<AdminActionResult> {
	try {
		const refusal = (await Promise.all(ids.map(write))).find(isRefusal);
		return refusal
			? { ok: false, error: refusal.error ?? fallback }
			: { ok: true };
	} catch (error) {
		return { ok: false, error: errorMessage(error, fallback) };
	}
}
