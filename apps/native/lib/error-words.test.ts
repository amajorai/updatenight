import { describe, expect, it } from "bun:test";
import { errorWords, isGone, shouldRetry } from "./error-words";

function answer(status: number, message: string): Error {
	return Object.assign(new Error(message), { status });
}

const TIMED_OUT = Object.assign(new Error("Aborted"), { name: "AbortError" });

describe("errorWords", () => {
	it("says the connection failed instead of the phone's technical words", () => {
		const words =
			"Could not reach Update Night. Check your connection and try again.";
		expect(errorWords(new TypeError("Network request failed"))).toBe(words);
		expect(errorWords(new TypeError("Failed to fetch"))).toBe(words);
		expect(errorWords(TIMED_OUT)).toBe(words);
	});

	it("keeps the API's own words for a question it refused", () => {
		expect(errorWords(answer(400, "That search is too long."))).toBe(
			"That search is too long.",
		);
	});

	it("has plain words for a lost sign-in, a missing page and a server fault", () => {
		expect(errorWords(answer(401, "Unauthorized"))).toBe(
			"Your sign-in has ended. Please sign in again.",
		);
		expect(errorWords(answer(404, "STORY_NOT_FOUND"))).toBe(
			"This is not here any more.",
		);
		expect(errorWords(answer(502, "Bad gateway"))).toBe(
			"Update Night has a problem right now. Please try again in a moment.",
		);
	});

	it("does not show the words of a fault in the app itself", () => {
		expect(errorWords(new TypeError("undefined is not an object"))).toBe(
			"Something went wrong. Please try again.",
		);
		expect(errorWords(undefined)).toBe(
			"Something went wrong. Please try again.",
		);
	});
});

describe("isGone", () => {
	it("is true only for a 404 of the API", () => {
		expect(isGone(answer(404, "Not found"))).toBe(true);
		expect(isGone(answer(500, "Not found"))).toBe(false);
		expect(isGone(new Error("Not found"))).toBe(false);
	});
});

describe("shouldRetry", () => {
	it("asks twice more after a lost connection or a server fault", () => {
		const offline = new TypeError("Network request failed");
		expect(shouldRetry(0, offline)).toBe(true);
		expect(shouldRetry(1, offline)).toBe(true);
		expect(shouldRetry(2, offline)).toBe(false);
		expect(shouldRetry(0, answer(503, "Busy"))).toBe(true);
	});

	it("does not ask again when the answer will be the same", () => {
		expect(shouldRetry(0, answer(404, "Not found"))).toBe(false);
		expect(shouldRetry(0, answer(401, "Unauthorized"))).toBe(false);
		expect(shouldRetry(0, TIMED_OUT)).toBe(false);
	});
});
