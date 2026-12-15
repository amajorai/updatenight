import { describe, expect, test } from "bun:test";
import { MAX_ATTEMPTS } from "./deps.ts";
import {
	classifyFailure,
	failureStage,
	gaveUpFields,
} from "./failure-causes.ts";

describe("classifyFailure", () => {
	test("the model leaving an item out is a cause of the item", () => {
		expect(classifyFailure("triage: no answer for this item")).toEqual({
			key: "no-triage-answer",
			skipReason: "the model gave no triage answer",
			detail: null,
			transient: false,
		});
		expect(classifyFailure("news: no answer for this item")).toMatchObject({
			key: "no-news-answer",
			transient: false,
		});
	});

	test("an unreadable page names the fetch problem as its detail", () => {
		expect(
			classifyFailure(
				"extract: page unreadable and no shared context (Component page returned HTTP 403)"
			)
		).toEqual({
			key: "unreadable-no-context",
			skipReason: "page unreadable and nothing was shared about it",
			detail: null,
			transient: false,
		});
		expect(
			classifyFailure(
				"extract: page unreadable and no shared context (The operation timed out.)"
			)
		).toMatchObject({
			key: "unreadable-no-context",
			detail: "timeout",
			transient: true,
		});
		expect(
			classifyFailure(
				"extract: page unreadable and no shared context (GitHub API 403 for acme/tool)"
			)
		).toMatchObject({ detail: "rate-limit", transient: true });
		expect(
			classifyFailure(
				"extract: page unreadable (Component page returned HTTP 503) and the shared context does not say what the product is"
			)
		).toMatchObject({
			key: "unreadable-no-product",
			detail: "server-error",
			transient: true,
		});
	});

	test("a gone or blocked repo, no product name and an unusable answer are item causes", () => {
		expect(
			classifyFailure("extract: GitHub API 403: Repository access blocked")
		).toMatchObject({ key: "repo-gone", transient: false });
		expect(classifyFailure("extract: GitHub API 410")).toMatchObject({
			key: "repo-gone",
		});
		expect(
			classifyFailure("extract: answer had no product name")
		).toMatchObject({
			key: "no-product-name",
			skipReason: "the model named no product",
		});
		expect(
			classifyFailure("triage: AI answer was not valid JSON")
		).toMatchObject({ key: "unusable-answer", transient: false });
	});

	test("a transient error alone keeps the row failed when it gives up", () => {
		expect(classifyFailure("extract: Timeout after 240000ms")).toEqual({
			key: "timeout",
			skipReason: null,
			detail: "timeout",
			transient: true,
		});
		expect(classifyFailure("news: fetch failed")).toMatchObject({
			key: "network",
			skipReason: null,
		});
	});

	test("an AI backend or database error is not the item's fault", () => {
		for (const error of [
			"extract: disk full",
			"triage: OpenCode chat request failed with status 401",
			"",
		]) {
			expect(classifyFailure(error)).toEqual({
				key: "other",
				skipReason: null,
				detail: null,
				transient: false,
			});
		}
		expect(classifyFailure()).toMatchObject({ key: "other" });
	});
});

test("failureStage reads the stage prefix", () => {
	expect(failureStage("extract: disk full")).toBe("extract");
	expect(failureStage("triage: no answer for this item")).toBe("triage");
	expect(failureStage("news: x")).toBe("news");
	expect(failureStage("something else")).toBe("unknown");
	expect(failureStage()).toBe("unknown");
});

test("a row that gave up is skipped, done and no longer failed", () => {
	expect(gaveUpFields("the model named no product")).toEqual({
		failed: false,
		processed: true,
		"triage.type": "skip",
		"triage.skipReason": `the model named no product (gave up after ${MAX_ATTEMPTS} tries)`,
	});
});
