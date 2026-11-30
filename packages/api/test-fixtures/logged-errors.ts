import { spyOn } from "bun:test";

// Runs `run` with console.error silenced and returns its result with the
// lines it logged, so a test can check that a failure was logged without the
// text of the user. `run` may answer directly or with a promise, like
// app.request of Hono.
export async function withLoggedErrors<T>(
	run: () => T | PromiseLike<T>
): Promise<{ result: T; lines: string[] }> {
	const errorLog = spyOn(console, "error").mockImplementation(() => undefined);
	try {
		const result = await run();
		return {
			result,
			lines: errorLog.mock.calls.map((call) => call.join(" ")),
		};
	} finally {
		errorLog.mockRestore();
	}
}
