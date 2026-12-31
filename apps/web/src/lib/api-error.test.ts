import { describe, expect, it } from "bun:test";
import {
	ApiError,
	isNotFoundError,
	isOfflineError,
	OfflineError,
	problemText,
} from "./api-error";
import { NEEDS_CONNECTION } from "./offline/online";

describe("isNotFoundError", () => {
	it("is true for a 404 answer", () => {
		expect(isNotFoundError(new ApiError(404, "/api/entries/tool/x"))).toBe(
			true
		);
	});

	it("is false for server errors and network failures", () => {
		expect(isNotFoundError(new ApiError(500, "/api/entries"))).toBe(false);
		expect(isNotFoundError(new TypeError("fetch failed"))).toBe(false);
		expect(isNotFoundError(null)).toBe(false);
	});

	it("is false for a request that failed without a connection", () => {
		expect(isNotFoundError(new OfflineError("/api/entries"))).toBe(false);
	});

	it("keeps the status and a readable message", () => {
		const error = new ApiError(503, "/api/brands");
		expect(error.status).toBe(503);
		expect(error.message).toBe("API error 503: /api/brands");
	});
});

describe("OfflineError", () => {
	it("has a message a visitor can read", () => {
		const error = new OfflineError("/api/collections");
		expect(error.message).toBe(NEEDS_CONNECTION);
		expect(error.message).not.toContain("/api/");
		expect(error.path).toBe("/api/collections");
		expect(isOfflineError(error)).toBe(true);
	});

	it("is not any other error", () => {
		expect(isOfflineError(new ApiError(503, "/api/brands"))).toBe(false);
		expect(isOfflineError(new TypeError("Failed to fetch"))).toBe(false);
		expect(isOfflineError(undefined)).toBe(false);
	});
});

describe("problemText", () => {
	const path = "/api/community/feed";
	const words = "Could not post. Try again.";

	it("never shows an address or the browser's own words", () => {
		expect(problemText(new ApiError(500, path), words)).toBe(words);
		expect(problemText(new TypeError("Failed to fetch"), words)).toBe(words);
		expect(problemText(undefined, words)).toBe(words);
	});

	it("says so when there is no connection or too much was sent", () => {
		expect(problemText(new OfflineError(path), words)).toBe(NEEDS_CONNECTION);
		expect(problemText(new ApiError(429, path), words)).toContain("later");
	});

	it("does not show the code of a fault in the API", () => {
		const fault = new ApiError(500, path, {
			error: "internal_error",
			message: "Something went wrong. Try again.",
		});
		expect(problemText(fault, words)).toBe(words);
	});

	it("passes on what the API said", () => {
		const error = new ApiError(400, path, { error: "No such project." });
		expect(problemText(error, words)).toBe("No such project.");
	});
});
