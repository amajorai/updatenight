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
