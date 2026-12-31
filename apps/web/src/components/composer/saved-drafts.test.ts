import { describe, expect, test } from "bun:test";
import type { SavedPostDraft } from "@updatenight/types";
import { ApiError, OfflineError } from "@/src/lib/api-error";
import {
	draftBody,
	draftPath,
	draftProblem,
	notReady,
	sameDraft,
	savedLine,
	withDraft,
	withoutDraft,
} from "./saved-drafts";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const PHOTO = {
	alt: "",
	id: "photo-1",
	name: "page.png",
	url: "https://files.example.test/photo-1.png",
};

function saved(key: string, minutesAgo: number): SavedPostDraft {
	return {
		key,
		markdown: `Draft ${key}`,
		photos: [],
		projectId: null,
		savedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
		type: "build-update",
	};
}

const IDLE = { busy: false, failed: false };

describe("saving what is in the box", () => {
	test("sends the words, the photos and the options, nothing else", () => {
		const box = {
			markdown: "Out **now**",
			photos: [{ ...PHOTO, saved: true }],
			projectId: "",
			savedKey: "key-1",
			type: "launch" as const,
		};
		expect(draftBody(box)).toEqual({
			markdown: "Out **now**",
			photos: [PHOTO],
			projectId: null,
			type: "launch",
		});
	});

	test("tells the reactions switch only when it is on", () => {
		const draft = saved("a", 1);
		expect(draftBody(draft)).not.toHaveProperty("allowReactions");
		expect(draftBody({ ...draft, allowReactions: true })).toHaveProperty(
			"allowReactions",
			true
		);
		expect(sameDraft(draft, { ...draft, allowReactions: true })).toBe(false);
		expect(sameDraft(draft, { ...draft, allowReactions: false })).toBe(true);
	});

	test("knows when there is nothing new to save", () => {
		const draft = saved("a", 1);
		expect(sameDraft(draft, { ...draft, markdown: "Draft a\n" })).toBe(true);
		expect(sameDraft(draft, { ...draft, markdown: "Draft b" })).toBe(false);
		expect(sameDraft(draft, { ...draft, type: "launch" })).toBe(false);
		expect(sameDraft(draft, { ...draft, photos: [PHOTO] })).toBe(false);
	});

	test("says why a box cannot be saved yet", () => {
		const words = { markdown: "Hi", photos: [] };
		expect(notReady(words, IDLE)).toBeNull();
		expect(notReady({ markdown: "", photos: [PHOTO] }, IDLE)).toBeNull();
		expect(notReady({ markdown: "  ", photos: [] }, IDLE)).toBe(
			"Write something first."
		);
		expect(notReady(words, { busy: true, failed: false })).toContain("Wait");
		expect(notReady(words, { busy: false, failed: true })).toContain("Remove");
		expect(notReady({ markdown: "a".repeat(10_001), photos: [] }, IDLE)).toBe(
			"A draft holds up to 10,000 characters."
		);
	});
});

describe("the list of drafts", () => {
	test("puts the draft saved last first, and has it once", () => {
		const list = [saved("a", 5), saved("b", 10)];
		const again = withDraft(list, saved("b", 0));
		expect(again.map((draft) => draft.key)).toEqual(["b", "a"]);
	});

	test("puts a draft back where it was when deleting it failed", () => {
		const list = [saved("a", 5), saved("b", 10), saved("c", 15)];
		const back = withDraft(withoutDraft(list, "b"), saved("b", 10));
		expect(back.map((draft) => draft.key)).toEqual(["a", "b", "c"]);
	});

	test("says what a draft is and when it was saved", () => {
		const draft = saved("a", 5);
		expect(savedLine(draft, "Build update", NOW)).toBe("Build update · 5m ago");
		expect(savedLine({ ...draft, photos: [PHOTO] }, "Just launched", NOW)).toBe(
			"Just launched · 5m ago · 1 photo"
		);
	});
});

describe("a request that failed", () => {
	test("says what to do, never the number of the error", () => {
		const path = draftPath("a");
		expect(path).toBe("/api/community/drafts/a");
		expect(draftProblem(new ApiError(409, path), "save")).toBe(
			"You have 50 drafts. Delete one to save another."
		);
		expect(draftProblem(new ApiError(429, path), "save")).toContain("later");
		expect(draftProblem(new ApiError(500, path), "save")).toBe(
			"The draft could not be saved. Try again."
		);
		expect(draftProblem(new TypeError("Failed to fetch"), "delete")).toBe(
			"The draft could not be deleted. Try again."
		);
	});

	test("says so when there is no connection", () => {
		const offline = new OfflineError(draftPath("a"));
		expect(draftProblem(offline, "load")).toBe(offline.message);
	});
});
