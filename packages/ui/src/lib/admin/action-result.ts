/** What an admin write returns when it reports failure instead of throwing. */
export interface AdminActionResult {
	error?: string;
	ok: boolean;
}

/** "1 user", "3 users"; `plural` for nouns that do not just take an s. */
export function countLabel(
	count: number,
	noun: string,
	plural = `${noun}s`
): string {
	return `${count} ${count === 1 ? noun : plural}`;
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
 * The answer of a write that reports failure instead of throwing, for a page
 * that expects a throw. A server action has to report: the words of an error
 * it throws are replaced on the live site.
 */
export function orThrow<T extends object>(
	result: AdminActionResult & Partial<T>,
	fallback: string
): T {
	if (!result.ok) {
		throw new Error(result.error ?? fallback);
	}
	return result as unknown as T;
}

/**
 * Runs a write that fails by throwing or by returning an AdminActionResult
 * with ok false, and reports either way as an AdminActionResult.
 */
export async function settle(
	request: () => Promise<unknown>,
	fallback: string
): Promise<AdminActionResult> {
	try {
		const result = await request();
		return isRefusal(result)
			? { ok: false, error: result.error ?? fallback }
			: { ok: true };
	} catch (error) {
		return { ok: false, error: errorMessage(error, fallback) };
	}
}

/**
 * Runs writes at once and reports the first failure (see settle), so a page
 * says "Saved" only when every write was accepted.
 */
export async function settleAll(
	requests: (() => Promise<unknown>)[],
	fallback: string
): Promise<AdminActionResult> {
	const results = await Promise.all(
		requests.map((request) => settle(request, fallback))
	);
	return results.find((result) => !result.ok) ?? { ok: true };
}

/**
 * Runs a one-row write for every id, for apps that have no bulk endpoint, and
 * reports the first failure (see settle) as an AdminActionResult.
 */
export async function runForEachId(
	ids: string[],
	write: (id: string) => Promise<unknown>,
	fallback: string
): Promise<AdminActionResult> {
	return await settleAll(
		ids.map((id) => () => write(id)),
		fallback
	);
}
