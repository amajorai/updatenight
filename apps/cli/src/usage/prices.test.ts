import { describe, expect, test } from "bun:test";
import type { UsageEvent } from "./event.ts";
import {
	eventCostUsd,
	findModelPrice,
	MODEL_PRICES,
	modelFamily,
	PRICES_AS_OF,
} from "./prices.ts";

const event = (overrides: Partial<UsageEvent>): UsageEvent => ({
	cacheReadTokens: 0,
	cacheWrite1hTokens: 0,
	cacheWriteTokens: 0,
	fast: false,
	inputTokens: 0,
	model: "claude-opus-5-5",
	outputTokens: 0,
	project: "sample-app",
	time: 0,
	tool: "claude-code",
	usOnly: false,
	...overrides,
});

describe("model prices", () => {
	test("is dated", () => {
		expect(PRICES_AS_OF).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	test("matches dated snapshots and provider prefixes to their family", () => {
		expect(modelFamily("claude-opus-5-5-20261101")).toBe("claude-opus-5-5");
		expect(modelFamily("anthropic/Claude-Sonnet-5-5")).toBe(
			"claude-sonnet-5-5",
		);
		expect(modelFamily("gpt-5.5-2026-04-23")).toBe("gpt-5.5");
		expect(findModelPrice("claude-opus-5-5[1m]")).toBe(
			MODEL_PRICES["claude-opus-5-5"] ?? null,
		);
	});

	test("never guesses a price for an unknown or different model", () => {
		expect(findModelPrice("gpt-5.5-pro")).toBeNull();
		expect(findModelPrice("gemma-4-E2B-it-Q4_K_M")).toBeNull();
		expect(
			eventCostUsd(event({ inputTokens: 1000, model: "mystery" })),
		).toBeNull();
	});
});

describe("eventCostUsd", () => {
	test("prices every kind of token, 1-hour cache writes higher", () => {
		// Opus 5.5: $4 in, $20 out, $5 5m write, $8 1h write, $0.20 read per MTok.
		const cost = eventCostUsd(
			event({
				cacheReadTokens: 1_000_000,
				cacheWrite1hTokens: 1_000_000,
				cacheWriteTokens: 2_000_000,
				inputTokens: 1_000_000,
				outputTokens: 1_000_000,
			}),
		);
		expect(cost).toBeCloseTo(4 + 20 + 5 + 8 + 0.2, 6);
	});

	test("applies fast mode and US-only multipliers", () => {
		const base = event({ inputTokens: 1_000_000 });
		expect(eventCostUsd({ ...base, fast: true })).toBeCloseTo(8, 6);
		expect(eventCostUsd({ ...base, usOnly: true })).toBeCloseTo(4.4, 6);
	});

	test("uses long-prompt prices per request", () => {
		const short = event({
			inputTokens: 100_000,
			model: "claude-haiku-5-5",
		});
		const long = { ...short, cacheReadTokens: 1 };
		expect(eventCostUsd(short)).toBeCloseTo(0.01, 6);
		expect(eventCostUsd(long)).toBeCloseTo(0.05 + 0.000_000_05, 9);
	});

	test("prices Codex cached input as cache reads", () => {
		const request = event({
			cacheReadTokens: 100_000,
			inputTokens: 100_000,
			model: "gpt-5.5",
			outputTokens: 100_000,
			tool: "codex",
		});
		// gpt-5.5: $5 in, $0.50 cached in, $30 out per MTok.
		expect(eventCostUsd(request)).toBeCloseTo(0.5 + 0.05 + 3, 6);
		// Over 272K prompt tokens: $10, $1, $45.
		expect(eventCostUsd({ ...request, cacheReadTokens: 200_000 })).toBeCloseTo(
			1 + 0.2 + 4.5,
			6,
		);
	});
});
