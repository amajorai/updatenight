import type { UsageEvent } from "./event.ts";

/** The day the prices below were read from the providers' pricing pages. */
export const PRICES_AS_OF = "2026-12-11";

/** US dollars per million tokens. */
export interface TokenPrices {
	readonly cacheRead: number;
	/** Writes to a 5-minute cache, and to any cache when only one is sold. */
	readonly cacheWrite: number;
	/** Writes to a 1-hour cache (Anthropic). */
	readonly cacheWrite1h: number;
	readonly input: number;
	readonly output: number;
}

export interface ModelPrice extends TokenPrices {
	/** Price multiplier for fast mode, where the provider sells it. */
	readonly fastMultiplier?: number;
	/**
	 * Higher prices for a request whose prompt (input plus cache reads and
	 * writes) is over `overTokens`.
	 */
	readonly longPrompt?: {
		readonly overTokens: number;
		readonly prices: TokenPrices;
	};
}

/** Anthropic prices US-only inference (`inference_geo: "us"`) at 1.1x. */
const US_ONLY_MULTIPLIER = 1.1;
const TOKENS_PER_PRICE_UNIT = 1_000_000;

// Anthropic, "Model pricing" table and the fast mode table:
// https://platform.claude.com/docs/en/about-claude/pricing
// (docs.claude.com/en/docs/about-claude/pricing redirects there; also linked
// from https://www.anthropic.com/pricing). Read 2026-12-11.
const FABLE_MYTHOS_5_2: ModelPrice = {
	cacheRead: 0.2,
	cacheWrite: 10,
	cacheWrite1h: 16,
	fastMultiplier: 2,
	input: 8,
	output: 40,
};

// OpenAI, standard tier: https://openai.com/api/pricing (the price list is
// at https://developers.openai.com/api/docs/pricing). OpenAI does not charge
// for cache writes. Read 2026-12-11.

/**
 * Prices of the models found in Claude Code, Codex and Gemini CLI logs.
 * Model ids are matched by family: a dated snapshot such as
 * "claude-opus-5-5-20261101" or a provider prefix such as "anthropic/" uses
 * the family's price. A model not listed here has no price and costs 0.
 */
export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
	"claude-fable-5-2": FABLE_MYTHOS_5_2,
	"claude-haiku-5-5": {
		cacheRead: 0.01,
		cacheWrite: 0.125,
		cacheWrite1h: 0.2,
		input: 0.1,
		longPrompt: {
			overTokens: 100_000,
			prices: {
				cacheRead: 0.05,
				cacheWrite: 0.625,
				cacheWrite1h: 1,
				input: 0.5,
				output: 2.5,
			},
		},
		output: 0.5,
	},
	"claude-mythos-5-2": FABLE_MYTHOS_5_2,
	"claude-opus-5-5": {
		cacheRead: 0.2,
		cacheWrite: 5,
		cacheWrite1h: 8,
		fastMultiplier: 2,
		input: 4,
		output: 20,
	},
	"claude-sonnet-5-5": {
		cacheRead: 0.1,
		cacheWrite: 2.5,
		cacheWrite1h: 4,
		input: 2,
		output: 10,
	},
	"gpt-5.5": {
		cacheRead: 0.5,
		cacheWrite: 0,
		cacheWrite1h: 0,
		input: 5,
		longPrompt: {
			overTokens: 272_000,
			prices: {
				cacheRead: 1,
				cacheWrite: 0,
				cacheWrite1h: 0,
				input: 10,
				output: 45,
			},
		},
		output: 30,
	},
};

const PROVIDER_PREFIX = /^.*\//;
const BRACKET_SUFFIX = /\[[^\]]*\]$/;
const DATE_SUFFIX = /-(\d{8}|\d{4}-\d{2}-\d{2})$/;

/** The price-table key a model id belongs to: lowercase, no prefix or date. */
export const modelFamily = (model: string): string =>
	model
		.trim()
		.toLowerCase()
		.replace(PROVIDER_PREFIX, "")
		.replace(BRACKET_SUFFIX, "")
		.replace(DATE_SUFFIX, "");

/** The price of a model, or null when it has none. */
export const findModelPrice = (model: string): ModelPrice | null =>
	MODEL_PRICES[modelFamily(model)] ?? null;

/** The US dollar cost of one request, or null when its model has no price. */
export const eventCostUsd = (event: UsageEvent): number | null => {
	const price = findModelPrice(event.model);
	if (!price) {
		return null;
	}
	const prompt =
		event.inputTokens + event.cacheReadTokens + event.cacheWriteTokens;
	const prices =
		price.longPrompt && prompt > price.longPrompt.overTokens
			? price.longPrompt.prices
			: price;
	const cacheWrite1h = Math.min(
		event.cacheWrite1hTokens,
		event.cacheWriteTokens,
	);
	const base =
		event.inputTokens * prices.input +
		event.outputTokens * prices.output +
		event.cacheReadTokens * prices.cacheRead +
		(event.cacheWriteTokens - cacheWrite1h) * prices.cacheWrite +
		cacheWrite1h * prices.cacheWrite1h;
	const fast = event.fast ? (price.fastMultiplier ?? 1) : 1;
	const region = event.usOnly ? US_ONLY_MULTIPLIER : 1;
	return (base * fast * region) / TOKENS_PER_PRICE_UNIT;
};
