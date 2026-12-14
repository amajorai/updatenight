// The switch for the test-only /debug/error page. Off by default: only a
// server started with UN_DEBUG_ERROR_PAGE=1 shows it.

export function debugErrorPageOn(
	env: Record<string, string | undefined> = process.env
): boolean {
	return env.UN_DEBUG_ERROR_PAGE === "1";
}
