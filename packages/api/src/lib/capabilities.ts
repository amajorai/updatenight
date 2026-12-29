import { proDiscordOn } from "./pro-discord/config.ts";

// Which optional features this deployment can serve. A feature that depends
// on a provider key is off when the key is missing. Chat then answers 503
// before any quota is charged; search answers by keyword instead and needs no
// key. Only booleans leave this module: no key, no key name and no provider
// name.

export interface Capabilities {
	/** AI chat (`/ai` and `/api/chat`). */
	chat: boolean;
	/** The private Discord group of Pro members (`/api/pro-discord`). */
	proDiscord: boolean;
	/**
	 * Search by meaning on `POST /api/search`. When false the route answers
	 * by keyword, which works for everybody.
	 */
	semanticSearch: boolean;
}

/**
 * The model provider of AI chat: the OpenCode Go plan when its key is set
 * (the plan is already paid for the ingest jobs), else Google when its key is
 * set, else none and chat is off. Server side only, never sent to clients.
 */
export type ChatProvider = "google" | "opencode";

type EnvSource = Record<string, string | undefined>;

function isSet(value: string | undefined): boolean {
	return typeof value === "string" && value.trim() !== "";
}

/** Which provider answers chat, or null when no chat key is set. */
export function chatProvider(
	source: EnvSource = process.env
): ChatProvider | null {
	if (isSet(source.OPENCODE_API_KEY)) {
		return "opencode";
	}
	return isSet(source.GOOGLE_GENERATIVE_AI_API_KEY) ? "google" : null;
}

/** True when a chat model can be called. */
export function chatAvailable(source: EnvSource = process.env): boolean {
	return chatProvider(source) !== null;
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
		proDiscord: proDiscordOn(source),
		semanticSearch: semanticSearchAvailable(source),
	};
}

export const CHAT_UNAVAILABLE = {
	error: "AI chat is not available on this server.",
	reason: "chat_unavailable",
} as const;
