import { describe, expect, it } from "bun:test";
import { ApiError, isNotFoundError } from "./api-error";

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

	it("keeps the status and a readable message", () => {
		const error = new ApiError(503, "/api/brands");
		expect(error.status).toBe(503);
		expect(error.message).toBe("API error 503: /api/brands");
	});
});
