import type { UsageTool } from "@updatenight/types/usage";

/**
 * One billed model request read from a local log, before grouping. Counts are
 * split the way providers bill them: `inputTokens` never includes cached
 * tokens, and `cacheWrite1hTokens` is the part of `cacheWriteTokens` written
 * to a one-hour cache (billed higher by Anthropic).
 */
export interface UsageEvent {
	readonly cacheReadTokens: number;
	readonly cacheWrite1hTokens: number;
	readonly cacheWriteTokens: number;
	/** Set when the request ran in a provider's priced-up fast mode. */
	readonly fast: boolean;
	readonly inputTokens: number;
	readonly model: string;
	readonly outputTokens: number;
	/** Last part of the working folder's name, never a path. */
	readonly project: string;
	/** Milliseconds since the epoch. */
	readonly time: number;
	readonly tool: UsageTool;
	/** Set when the request was pinned to US-only inference (priced 1.1x). */
	readonly usOnly: boolean;
}

/** A non-negative whole token count, or 0 for anything else. */
export const tokenCount = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;

/** True when an event counts no tokens at all. */
export const isEmptyEvent = (event: UsageEvent): boolean =>
	event.inputTokens +
		event.outputTokens +
		event.cacheReadTokens +
		event.cacheWriteTokens ===
	0;
