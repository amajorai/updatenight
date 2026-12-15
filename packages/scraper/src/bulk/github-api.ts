// One GitHub REST call of the content reader, with the retries a long
// pipeline run needs: a network error, a timeout, a 5xx answer or a short
// secondary rate limit is tried again after a pause. The hourly rate limit
// (or a long secondary one) is thrown as GithubApiRateLimitError, so the
// caller can put the row off without counting a failed attempt.

const GITHUB_TIMEOUT_MS = 15_000;
/** The pauses before the second and third try. */
const RETRY_PAUSES_MS = [1000, 4000] as const;
/** A secondary rate limit asking for a longer wait puts the row off. */
const MAX_RETRY_AFTER_MS = 60_000;
const SECONDARY_LIMIT_RE = /secondary rate limit/i;

/** The start of the error text of a GitHub API rate limit. */
export const GITHUB_API_RATE_LIMIT = "GitHub API rate limit";

export interface GithubApiDeps {
	fetch?: typeof fetch;
	githubToken?: string;
	/** The pause between tries; tests pass one that does not wait. */
	sleep?: (ms: number) => Promise<void>;
}

export interface GithubAnswer {
	body: unknown;
	/** GitHub's error message, for an answer that is not OK. */
	message?: string;
	status: number;
}

export class GithubApiRateLimitError extends Error {
	constructor(resetAt: Date | null) {
		super(
			`${GITHUB_API_RATE_LIMIT} reached${resetAt ? ` until ${resetAt.toISOString()}` : ""}`
		);
		this.name = "GithubApiRateLimitError";
	}
}

export type GithubVerdict =
	| { kind: "final" }
	| { kind: "retry"; pauseMs: number }
	| { kind: "limit"; resetAt: Date | null };

function resetTime(headers: Headers): Date | null {
	const reset = Number(headers.get("x-ratelimit-reset"));
	return Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000) : null;
}

/**
 * What to do with a GitHub answer that is not OK, on try `attempt` (from
 * 0): give it back, try again after a pause, or stop at a rate limit.
 */
export function githubVerdict(
	status: number,
	headers: Headers,
	message: string,
	attempt: number,
	now = Date.now()
): GithubVerdict {
	const pause = RETRY_PAUSES_MS[attempt];
	const retryAfterMs = Number(headers.get("retry-after")) * 1000;
	const limitedStatus = status === 403 || status === 429;
	const secondary =
		SECONDARY_LIMIT_RE.test(message) || (limitedStatus && retryAfterMs > 0);
	if (secondary) {
		const waitMs = retryAfterMs > 0 ? retryAfterMs : (pause ?? 0);
		if (pause === undefined || waitMs > MAX_RETRY_AFTER_MS) {
			return { kind: "limit", resetAt: new Date(now + waitMs) };
		}
		return { kind: "retry", pauseMs: waitMs };
	}
	if (
		status === 429 ||
		(status === 403 && headers.get("x-ratelimit-remaining") === "0")
	) {
		return { kind: "limit", resetAt: resetTime(headers) };
	}
	if (status >= 500 && pause !== undefined) {
		return { kind: "retry", pauseMs: pause };
	}
	return { kind: "final" };
}

async function messageOf(response: Response): Promise<string> {
	const text = await response.text().catch(() => "");
	try {
		const message = (JSON.parse(text) as { message?: unknown }).message;
		return typeof message === "string" ? message : "";
	} catch {
		return "";
	}
}

const wait = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/** GET https://api.github.com<path>, tried up to three times. */
export async function githubJson(
	path: string,
	deps: GithubApiDeps
): Promise<GithubAnswer> {
	const doFetch = deps.fetch ?? fetch;
	const sleep = deps.sleep ?? wait;
	for (let attempt = 0; ; attempt++) {
		let response: Response;
		try {
			response = await doFetch(`https://api.github.com${path}`, {
				headers: {
					Accept: "application/vnd.github+json",
					...(deps.githubToken
						? { Authorization: `Bearer ${deps.githubToken}` }
						: {}),
					"User-Agent": "UpdateNightBot/1.0",
				},
				redirect: "follow",
				signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
			});
		} catch (error) {
			const pause = RETRY_PAUSES_MS[attempt];
			if (pause === undefined) {
				throw error;
			}
			await sleep(pause);
			continue;
		}
		if (response.ok) {
			return { status: response.status, body: await response.json() };
		}
		const message = await messageOf(response);
		const verdict = githubVerdict(
			response.status,
			response.headers,
			message,
			attempt
		);
		if (verdict.kind === "limit") {
			throw new GithubApiRateLimitError(verdict.resetAt);
		}
		if (verdict.kind === "final") {
			return { status: response.status, body: null, message };
		}
		await sleep(verdict.pauseMs);
	}
}
