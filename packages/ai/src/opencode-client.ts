/**
 * The OpenAI style HTTP client of the OpenCode Go plan, shared by the
 * embeddings (embed.ts) and the structured answers (opencode-query.ts).
 * Errors name the HTTP status only: never the key or the answer body.
 */

/** OpenAI style endpoint of the OpenCode Go plan: embeddings and chat. */
export const OPENCODE_DEFAULT_BASE_URL =
	"https://opencode.ai/inference/go/openai/v1";

/** Go asks every client to name itself instead of a generic HTTP library. */
export const OPENCODE_USER_AGENT = "updatenight-ingest";

const RE_TRAILING_SLASHES = /\/+$/;
const SECOND_MS = 1000;

export interface OpenCodeConnection {
	apiKey: string;
	/** Unset or blank means OPENCODE_DEFAULT_BASE_URL. */
	baseUrl?: string;
}

export interface OpenCodePost {
	/** Tries in all. A 429 or 5xx status is tried again, any other is not. */
	attempts: number;
	body: unknown;
	connection: OpenCodeConnection;
	/** Start of the error message, as in "<label> request failed with status 429". */
	errorLabel: string;
	/** Extra request headers, such as the session header of a chat. */
	headers?: Record<string, string>;
	/** Path under the base URL, such as "/embeddings". */
	path: string;
	/** Wait before the second try; doubles before each later one. */
	retryBaseMs: number;
	/** The abort signal of one try. */
	signal: () => AbortSignal;
}

/** A refused request: its status and, for a 429, how long to wait. */
export class OpenCodeStatusError extends Error {
	readonly retryAfterMs: number | null;
	readonly status: number;

	constructor(label: string, status: number, retryAfterMs: number | null) {
		super(`${label} request failed with status ${status}`);
		this.name = "OpenCodeStatusError";
		this.status = status;
		this.retryAfterMs = retryAfterMs;
	}
}

export function openCodeUrl(baseUrl: string | undefined, path: string): string {
	const base = baseUrl?.trim() ? baseUrl.trim() : OPENCODE_DEFAULT_BASE_URL;
	return `${base.replace(RE_TRAILING_SLASHES, "")}${path}`;
}

/** Seconds of a Retry-After header, or null when it is missing or a date. */
function retryAfterMs(response: Response): number | null {
	const seconds = Number(response.headers.get("retry-after"));
	return Number.isFinite(seconds) && seconds > 0 ? seconds * SECOND_MS : null;
}

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** POSTs JSON and answers the parsed JSON of the first successful try. */
export async function postOpenCode(post: OpenCodePost): Promise<unknown> {
	const url = openCodeUrl(post.connection.baseUrl, post.path);
	let failure = new OpenCodeStatusError(post.errorLabel, 0, null);
	for (let attempt = 1; attempt <= post.attempts; attempt++) {
		const response = await fetch(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${post.connection.apiKey}`,
				"Content-Type": "application/json",
				"User-Agent": OPENCODE_USER_AGENT,
				...post.headers,
			},
			body: JSON.stringify(post.body),
			signal: post.signal(),
		});
		if (response.ok) {
			return response.json();
		}
		const { status } = response;
		await response.body?.cancel().catch(() => undefined);
		failure = new OpenCodeStatusError(
			post.errorLabel,
			status,
			status === 429 ? retryAfterMs(response) : null
		);
		const retry = status === 429 || status >= 500;
		if (!retry || attempt === post.attempts) {
			break;
		}
		await wait(post.retryBaseMs * 2 ** (attempt - 1));
	}
	throw failure;
}
