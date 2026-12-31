import { afterEach, beforeEach, expect, setSystemTime } from "bun:test";

// The checks the limited routes share: how a test fills a limit, races it and
// reads the 429 answer of the search limits.

type Send = () => Response | Promise<Response>;

export interface LimitBody {
	error: string;
	reason: string;
	retryAfterSeconds: number;
}

// Holds the clock still during each test of the file. The limits count per
// minute of the clock, so a test that ran across the turn of a minute started
// with an empty count halfway and saw no 429.
export function holdClock() {
	beforeEach(() => {
		setSystemTime(new Date());
	});
	afterEach(() => {
		setSystemTime();
	});
}

// Sends `times` requests one after the other and returns their statuses.
export async function sendInTurn(times: number, send: Send): Promise<number[]> {
	const statuses: number[] = [];
	for (let i = 0; i < times; i++) {
		statuses.push((await send()).status);
	}
	return statuses;
}

// Sends `times` requests one after the other and expects each to pass.
export async function expectAllPass(times: number, send: Send) {
	expect(await sendInTurn(times, send)).toEqual(new Array(times).fill(200));
}

// Sends `limit + extra` requests at once and expects exactly `limit` to pass
// and the rest to be refused with 429.
export async function expectRaceHeldToLimit(
	limit: number,
	send: Send,
	extra = 25
) {
	const responses = await Promise.all(
		Array.from({ length: limit + extra }, () => send())
	);
	const statuses = responses.map((response) => response.status);

	expect(statuses.filter((status) => status === 200)).toHaveLength(limit);
	expect(statuses.filter((status) => status === 429)).toHaveLength(extra);
}

// The 429 answer of a search limit: a message, the reason, a wait of at most
// `maxSeconds` that the Retry-After header repeats, and no other field.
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
	expect(Object.keys(body).sort()).toEqual([
		"error",
		"reason",
		"retryAfterSeconds",
	]);
	return body;
}
