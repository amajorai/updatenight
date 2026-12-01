import { expect } from "bun:test";

/** The body of a 429 answer of a limited search. */
export interface LimitBody {
	error: string;
	reason: string;
	retryAfterSeconds: number;
}

/**
 * Checks a refused search: status 429, the given reason, an error text, a
 * wait above 0 and at most `maxSeconds`, and the same wait in Retry-After.
 * Returns the body for the checks that are particular to one test.
 */
export async function expectLimitAnswer(
	response: Response,
	reason: string,
	maxSeconds: number
): Promise<LimitBody> {
	const body = (await response.json()) as LimitBody;
	expect(response.status).toBe(429);
	expect(body.reason).toBe(reason);
	expect(typeof body.error).toBe("string");
	expect(body.retryAfterSeconds).toBeGreaterThan(0);
	expect(body.retryAfterSeconds).toBeLessThanOrEqual(maxSeconds);
	expect(response.headers.get("Retry-After")).toBe(
		String(body.retryAfterSeconds)
	);
	return body;
}
