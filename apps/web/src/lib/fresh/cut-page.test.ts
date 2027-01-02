import { describe, expect, test } from "bun:test";
import {
	CUT_AGAIN_MS,
	type CutPage,
	claimCutReload,
	cutPageStep,
	hasText,
	isCutPageError,
} from "./cut-page";
import { memoryMarks } from "./test-marks";

const NOW = 1_800_000_000_000;

const cutPage = (now: Partial<CutPage> = {}): CutPage => {
	const marks = memoryMarks();
	return {
		address: "/directory",
		held: false,
		leaving: false,
		marks: () => marks,
		now: NOW,
		online: true,
		typed: false,
		...now,
	};
};

describe("which error it is", () => {
	test("only a connection that closed in the middle of the data", () => {
		expect(
			isCutPageError(
				new Error(
					"Minified React error #412; visit https://react.dev/errors/412 for the full message"
				)
			)
		).toBe(true);
		expect(isCutPageError(new Error("Connection closed."))).toBe(true);
	});

	test("no other error", () => {
		for (const message of [
			"Minified React error #419; visit https://react.dev/errors/419",
			"Minified React error #4120; visit https://react.dev/errors/4120",
			"The database said: Connection closed.",
			"Failed to fetch",
		]) {
			expect(isCutPageError(new Error(message))).toBe(false);
		}
		expect(isCutPageError("Connection closed.")).toBe(false);
		expect(isCutPageError(null)).toBe(false);
	});
});

describe("loading again", () => {
	test("once for each address, and again after a while", () => {
		const store = memoryMarks();
		const marks = () => store;
		expect(claimCutReload(marks, "/directory", NOW)).toBe(true);
		expect(claimCutReload(marks, "/directory", NOW + 5000)).toBe(false);
		expect(claimCutReload(marks, "/directory?page=2", NOW + 5000)).toBe(true);
		expect(claimCutReload(marks, "/directory", NOW + CUT_AGAIN_MS)).toBe(true);
	});

	test("never where the reload cannot be remembered", () => {
		const closed = () => {
			throw new Error("SecurityError");
		};
		expect(claimCutReload(closed, "/directory", NOW)).toBe(false);
		const forgets = () => ({ getItem: () => null, setItem: () => undefined });
		expect(claimCutReload(forgets, "/directory", NOW)).toBe(false);
	});

	test("at once, and the error screen when it is cut again", () => {
		const page = cutPage();
		expect(cutPageStep(page)).toBe("reload");
		expect(cutPageStep(page)).toBe("show");
	});

	test("never over typed text or an answer that still streams", () => {
		expect(cutPageStep(cutPage({ typed: true }))).toBe("show");
		expect(cutPageStep(cutPage({ held: true }))).toBe("show");
		expect(cutPageStep(cutPage({ online: false, typed: true }))).toBe("show");
	});

	test("waits offline and while the reader leaves, and keeps its one try", () => {
		const page = cutPage();
		expect(cutPageStep({ ...page, online: false })).toBe("wait");
		expect(cutPageStep({ ...page, leaving: true })).toBe("wait");
		expect(cutPageStep(page)).toBe("reload");
	});
});

describe("text in a field", () => {
	test("typed words and a chosen file count, empty and plain controls do not", () => {
		expect(hasText({ type: "text", value: "a post" })).toBe(true);
		expect(hasText({ type: "file", value: "C:\\fakepath\\a.png" })).toBe(true);
		expect(hasText({ textContent: "an article" })).toBe(true);
		expect(hasText({ type: "text", value: "  " })).toBe(false);
		expect(hasText({ type: "hidden", value: "token" })).toBe(false);
		expect(hasText({ type: "checkbox", value: "on" })).toBe(false);
		expect(hasText({ textContent: "" })).toBe(false);
	});
});
