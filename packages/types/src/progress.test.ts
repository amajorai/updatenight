import { describe, expect, it } from "bun:test";
import {
	checkProgressDraft,
	normalizeDraftProject,
	normalizeProgressDraft,
	PROGRESS_DRAFT_MAX_LENGTH,
} from "./progress.ts";

const codes = (text: string) => checkProgressDraft(text).map((p) => p.code);

describe("checkProgressDraft", () => {
	it("passes a short concrete update", () => {
		expect(
			checkProgressDraft(
				"Shipped CSV export on the billing page. Fixed the timezone bug in weekly reports."
			)
		).toEqual([]);
	});

	it("rejects empty and blank drafts", () => {
		expect(codes("")).toEqual(["empty"]);
		expect(codes("   \n\t  ")).toEqual(["empty"]);
	});

	it("rejects drafts under three words, links not counted", () => {
		expect(codes("Shipped it")).toEqual(["too-short"]);
		expect(codes("https://example.com/a https://example.com/b")).toEqual([
			"too-short",
		]);
	});

	it("rejects drafts over the length limit", () => {
		const long = `Shipped ${"export ".repeat(80)}`;
		expect(long.trim().length).toBeGreaterThan(PROGRESS_DRAFT_MAX_LENGTH);
		expect(codes(long)).toEqual(["too-long"]);
	});

	it("names each hype word once", () => {
		const problems = checkProgressDraft(
			"Shipped a Revolutionary, game-changing parser. Truly revolutionary."
		);
		expect(problems.map((p) => p.code)).toEqual(["hype"]);
		expect(problems[0]?.message).toContain('"revolutionary"');
		expect(problems[0]?.message).toContain('"game-changing"');
	});

	it("matches whole words only", () => {
		expect(codes("Fixed the epicenter map and the hugepages setting")).toEqual(
			[]
		);
	});

	it("rejects vague filler", () => {
		expect(codes("Made some progress on the app today")).toEqual(["vague"]);
		expect(codes("Various improvements to the dashboard code")).toEqual([
			"vague",
		]);
	});

	it("allows one emoji and rejects emoji spam", () => {
		expect(codes("Shipped dark mode for the docs 🌙")).toEqual([]);
		expect(codes("Shipped dark mode for the docs 🌙🚀🔥")).toEqual(["emoji"]);
	});

	it("rejects hashtag spam", () => {
		expect(codes("Shipped the export button #buildinpublic #dev")).toEqual([]);
		expect(codes("Shipped the export button #a #b #c")).toEqual(["hashtags"]);
	});

	it("does not count issue numbers as hashtags", () => {
		expect(codes("Fixed the login loop #101 #102 #103")).toEqual([]);
	});

	it("rejects shouting", () => {
		expect(codes("Shipped the export button!!")).toEqual(["shouting"]);
		expect(codes("FINALLY SHIPPED THE EXPORT button")).toEqual(["shouting"]);
		expect(codes("Moved the API from HTTP to HTTPS")).toEqual([]);
	});

	it("allows a few names in capitals in a longer draft", () => {
		expect(
			codes(
				"Shipped the JSON export, moved the docs to HTTPS and rewrote the README for the new install steps"
			)
		).toEqual([]);
	});

	it("lists every problem at once", () => {
		expect(codes("Amazing!!! 🚀🚀")).toEqual([
			"too-short",
			"hype",
			"emoji",
			"shouting",
		]);
	});
});

describe("normalizeProgressDraft", () => {
	it("trims, folds spaces and keeps at most one empty line", () => {
		expect(
			normalizeProgressDraft(
				"  Shipped \t export\r\n\r\n\r\n\r\nFixed  bug \u0007 "
			)
		).toBe("Shipped export\n\nFixed bug");
	});
});

describe("normalizeDraftProject", () => {
	it("keeps one short line or null", () => {
		expect(normalizeDraftProject("  my\napp ")).toBe("my app");
		expect(normalizeDraftProject("   ")).toBeNull();
		expect(normalizeDraftProject(undefined)).toBeNull();
		expect(normalizeDraftProject("x".repeat(200))?.length).toBe(80);
	});
});
