// Which optional features this deployment can serve. A feature that depends
// on a provider key is off when the key is missing. Chat then answers 503
// before any quota is charged; search answers by keyword instead and needs no
// key. Only booleans leave this module: no key, no key name and no provider
// name.

export interface Capabilities {
	/** AI chat (`/ai` and `/api/chat`). */
	chat: boolean;
	/**
	 * Search by meaning on `POST /api/search`. When false the route answers
	 * by keyword, which works for everybody.
	 */
	semanticSearch: boolean;
}

type EnvSource = Record<string, string | undefined>;

function isSet(value: string | undefined): boolean {
	return typeof value === "string" && value.trim() !== "";
}

/** True when a chat model can be called. */
export function chatAvailable(source: EnvSource = process.env): boolean {
	return isSet(source.GOOGLE_GENERATIVE_AI_API_KEY);
}

/**
 * True when a query can be embedded and matched as far as the settings go:
 * an embedding provider (the OpenCode key or the Google key) and the vector
 * store are both configured. Whether the store holds vectors is asked in
 * search-mode (`semanticSearchReady`).
 */
export function semanticSearchAvailable(
	source: EnvSource = process.env
): boolean {
	const provider =
		isSet(source.OPENCODE_API_KEY) ||
		isSet(source.GOOGLE_GENERATIVE_AI_API_KEY);
	return provider && isSet(source.POSTGRES_URL);
}

export function getCapabilities(source: EnvSource = process.env): Capabilities {
	return {
		chat: chatAvailable(source),
		semanticSearch: semanticSearchAvailable(source),
	};
}

export const CHAT_UNAVAILABLE = {
	error: "AI chat is not available on this server.",
	reason: "chat_unavailable",
} as const;
