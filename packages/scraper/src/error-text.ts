/** The message of a thrown value: an Error's message, anything else as a string. */
export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The message of a thrown value cut to `max` characters, for logs and stored errors. */
export function errorText(error: unknown, max = 500): string {
	return errorMessage(error).slice(0, max);
}

/** The first line of the message of a thrown value, cut to `max` characters. */
export function errorLine(error: unknown, max: number): string {
	return (errorMessage(error).split("\n")[0] ?? "").slice(0, max);
}
