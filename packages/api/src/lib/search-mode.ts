// Decides whether a search can be answered by meaning (embedding provider and
// vector store) or by keywords alone, and keeps the log of failures short.

import { semanticSearchAvailable } from "./capabilities.ts";

const MINUTE = 60_000;
// A store that holds vectors keeps them; an empty or unreachable one is asked
// again after a minute.
const READY_TTL = 10 * MINUTE;
const NOT_READY_TTL = MINUTE;
// A store that does not answer in this time counts as not ready, so that a
// hanging connection holds no search and no capabilities request for long.
const PROBE_TIMEOUT = 3000;
const MESSAGE_MAX_LENGTH = 200;

// A word of the user long enough to tell something about the search.
const USER_WORD = /[\p{L}\p{N}]{4,}/gu;

type Clock = () => number;

// True when a message repeats what the user searched for: the whole text, or
// one of its longer words (a provider may echo only a part of its input).
function holdsUserText(message: string, userText: string): boolean {
	const needle = userText.trim().toLowerCase();
	if (!needle) {
		return false;
	}
	const text = message.toLowerCase();
	return (
		text.includes(needle) ||
		(needle.match(USER_WORD) ?? []).some((word) => text.includes(word))
	);
}

/**
 * One line about a failure for the log. The message of the error is left out
 * when it holds the text a user searched for or a longer word of it, so that
 * text never reaches the log through an error.
 */
export function describeFailure(error: unknown, userText = ""): string {
	if (!(error instanceof Error)) {
		return "unknown failure";
	}
	const code = (error as { code?: unknown }).code;
	const label =
		typeof code === "string" || typeof code === "number"
			? `${error.name} (${code})`
			: error.name;
	const message = error.message.slice(0, MESSAGE_MAX_LENGTH);
	if (holdsUserText(message, userText)) {
		return `${label}: message withheld`;
	}
	return message ? `${label}: ${message}` : label;
}

/**
 * A log that writes a failure of one kind once per interval at most. Returns
 * whether the line was written.
 */
export function createFailureLog(
	options: {
		intervalMs?: number;
		now?: Clock;
		write?: (line: string) => void;
	} = {}
) {
	const intervalMs = options.intervalMs ?? MINUTE;
	const now = options.now ?? Date.now;
	const write = options.write ?? ((line: string) => console.error(line));
	const lastWritten = new Map<string, number>();
	return (kind: string, error: unknown, userText?: string): boolean => {
		const time = now();
		const last = lastWritten.get(kind);
		if (last !== undefined && time - last < intervalMs) {
			return false;
		}
		lastWritten.set(kind, time);
		write(`[search] ${kind}: ${describeFailure(error, userText)}`);
		return true;
	};
}

export const logSearchFailure = createFailureLog();

/**
 * Remembers whether the vector store holds vectors, so a request does not ask
 * the store each time. A failing check and one that takes too long count as
 * "no vectors".
 */
export function createVectorCheck(
	probe: () => Promise<boolean>,
	options: {
		now?: Clock;
		onFailure?: (error: unknown) => void;
		timeoutMs?: number;
	} = {}
) {
	const now = options.now ?? Date.now;
	const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT;
	let known: { ready: boolean; until: number } | undefined;
	let running: Promise<boolean> | undefined;
	const ask = async (): Promise<boolean> => {
		let ready = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			ready = await Promise.race([
				probe(),
				new Promise<never>((_, reject) => {
					timer = setTimeout(
						() => reject(new Error("vector store check timed out")),
						timeoutMs
					);
				}),
			]);
		} catch (error) {
			options.onFailure?.(error);
		} finally {
			clearTimeout(timer);
		}
		known = { ready, until: now() + (ready ? READY_TTL : NOT_READY_TTL) };
		return ready;
	};
	return {
		check(): Promise<boolean> {
			if (known && now() < known.until) {
				return Promise.resolve(known.ready);
			}
			running ??= ask().finally(() => {
				running = undefined;
			});
			return running;
		},
		reset(): void {
			known = undefined;
			running = undefined;
		},
	};
}

const vectorCheck = createVectorCheck(
	async () => {
		const { hasEntryVectors } = await import("@updatenight/db");
		return hasEntryVectors();
	},
	{ onFailure: (error) => logSearchFailure("vector store check failed", error) }
);

/**
 * True when a search can be answered by meaning right now: an embedding
 * provider and the vector store are configured and the store holds vectors.
 * Otherwise search answers by keywords.
 */
export function semanticSearchReady(
	source: Record<string, string | undefined> = process.env
): Promise<boolean> {
	if (!semanticSearchAvailable(source)) {
		return Promise.resolve(false);
	}
	return vectorCheck.check();
}

/** Forgets what is known about the vector store. For tests. */
export function resetSemanticSearchReady(): void {
	vectorCheck.reset();
}
