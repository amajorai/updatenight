import { ClaudeLimitError } from "./claude-accounts.ts";

/**
 * Which backend answers queryObject, chosen by the environment:
 * - AI_BACKEND unset (or "claude"): Claude subscription logins, the default.
 * - AI_BACKEND=opencode: the OpenAI style chat of the OpenCode Go plan, with
 *   the key OPENCODE_API_KEY and the model AI_MODEL (unset means
 *   OPENCODE_DEFAULT_MODEL). OPENCODE_BASE_URL is optional: unset means the
 *   Go endpoint, which serves chat and embeddings.
 * A wrong setting throws AiBackendConfigError; it never falls back to Claude.
 */
export type AiBackend =
	| { kind: "claude" }
	| { apiKey: string; baseUrl?: string; kind: "opencode"; model: string };

export type AiBackendKind = AiBackend["kind"];

/** The OpenCode Go model asked when AI_MODEL is unset. */
export const OPENCODE_DEFAULT_MODEL = "deepseek-v4.1-flash";

const SHOWN_VALUE_CHARS = 40;

export class AiBackendConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "AiBackendConfigError";
	}
}

/** Every OpenCode try answered 429: the plan's limit or a long rate limit. */
export class OpenCodeLimitError extends Error {
	readonly retryAt: Date;

	constructor(retryAt: Date) {
		super(
			`OpenCode answered 429 on every try: the plan is at its limit. Retry after ${retryAt.toISOString()}.`
		);
		this.name = "OpenCodeLimitError";
		this.retryAt = retryAt;
	}
}

function setting(value: string | undefined): string {
	return value?.trim() ?? "";
}

export function resolveAiBackend(
	source: Record<string, string | undefined> = process.env
): AiBackend {
	const name = setting(source.AI_BACKEND);
	if (name === "" || name === "claude") {
		return { kind: "claude" };
	}
	if (name !== "opencode") {
		throw new AiBackendConfigError(
			`AI_BACKEND "${name.slice(0, SHOWN_VALUE_CHARS)}" is not known. Use "opencode", or leave it unset for the Claude subscription logins.`
		);
	}
	const model = setting(source.AI_MODEL) || OPENCODE_DEFAULT_MODEL;
	const apiKey = setting(source.OPENCODE_API_KEY);
	if (!apiKey) {
		throw new AiBackendConfigError(
			"AI_BACKEND=opencode needs OPENCODE_API_KEY, the key of the OpenCode Go plan."
		);
	}
	const baseUrl = setting(source.OPENCODE_BASE_URL);
	return {
		kind: "opencode",
		apiKey,
		model,
		...(baseUrl ? { baseUrl } : {}),
	};
}

/**
 * The model that really answers a call asked of `claudeModel`: AI_MODEL on
 * the OpenCode backend, else the Claude model itself. Stored with results.
 */
export function aiModelId(
	claudeModel: string,
	source: Record<string, string | undefined> = process.env
): string {
	const backend = resolveAiBackend(source);
	return backend.kind === "opencode" ? backend.model : claudeModel;
}

/**
 * When a backend that stopped at its limit can run again, or null for any
 * other error. A stage stops on such an error instead of failing each item.
 */
export function aiLimitRetryAt(error: unknown): Date | null {
	if (
		error instanceof ClaudeLimitError ||
		error instanceof OpenCodeLimitError
	) {
		return error.retryAt;
	}
	return null;
}
