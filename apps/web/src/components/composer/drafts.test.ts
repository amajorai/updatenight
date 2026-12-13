import { describe, expect, test } from "bun:test";
import {
	clearDraft,
	DRAFT_MAX_AGE_MS,
	DRAFT_MAX_COUNT,
	type DraftStorage,
	draftKey,
	parseDraft,
	pruneDrafts,
	readDraft,
	type StoredDraft,
	writeDraft,
} from "./drafts";

function memoryStorage(): DraftStorage & { map: Map<string, string> } {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		key: (index) => [...map.keys()][index] ?? null,
		get length() {
			return map.size;
		},
		map,
		removeItem: (key) => {
			map.delete(key);
		},
		setItem: (key, value) => {
			map.set(key, value);
		},
	};
}

function draft(markdown: string, savedAt: number): StoredDraft {
	return {
		kind: null,
		markdown,
		projectId: null,
		replyTo: null,
		savedAt,
	};
}

const NOW = 1_800_000_000_000;

describe("drafts", () => {
	test("saves and reads a draft per place", () => {
		const storage = memoryStorage();
		writeDraft(storage, "post:abc", {
			...draft("Shipped the **new** search", NOW),
			replyTo: { handle: "mia", id: "r1" },
		});
		const read = readDraft(storage, "post:abc", NOW);
		expect(read?.markdown).toBe("Shipped the **new** search");
		expect(read?.replyTo).toEqual({ handle: "mia", id: "r1" });
		expect(readDraft(storage, "feed", NOW)).toBeNull();
	});

	test("an empty draft clears the place", () => {
		const storage = memoryStorage();
		writeDraft(storage, "feed", draft("hello", NOW));
		writeDraft(storage, "feed", draft("   ", NOW));
		expect(storage.map.has(draftKey("feed"))).toBe(false);
	});

	test("drafts older than 14 days are not restored and get pruned", () => {
		const storage = memoryStorage();
		storage.setItem(
			draftKey("feed"),
			JSON.stringify(draft("old", NOW - DRAFT_MAX_AGE_MS - 1))
		);
		expect(readDraft(storage, "feed", NOW)).toBeNull();
		pruneDrafts(storage, NOW);
		expect(storage.length).toBe(0);
	});

	test("keeps only the newest 30 drafts", () => {
		const storage = memoryStorage();
		for (let index = 0; index < DRAFT_MAX_COUNT + 5; index += 1) {
			writeDraft(storage, `post:${index}`, draft("text", NOW + index));
		}
		expect(storage.length).toBe(DRAFT_MAX_COUNT);
		expect(storage.map.has(draftKey("post:0"))).toBe(false);
		expect(storage.map.has(draftKey(`post:${DRAFT_MAX_COUNT + 4}`))).toBe(true);
	});

	test("leaves other keys alone and drops unreadable drafts", () => {
		const storage = memoryStorage();
		storage.setItem("theme", "dark");
		storage.setItem(draftKey("feed"), "{not json");
		pruneDrafts(storage, NOW);
		expect(storage.getItem("theme")).toBe("dark");
		expect(storage.map.has(draftKey("feed"))).toBe(false);
	});

	test("parseDraft rejects bad shapes and fills defaults", () => {
		expect(parseDraft(null)).toBeNull();
		expect(parseDraft('{"markdown":1}')).toBeNull();
		expect(
			parseDraft('{"markdown":"hi","savedAt":1,"replyTo":{"id":3}}')
		).toEqual({
			hadPhotos: false,
			kind: null,
			markdown: "hi",
			projectId: null,
			replyTo: null,
			savedAt: 1,
		});
	});

	test("clearDraft removes the place", () => {
		const storage = memoryStorage();
		writeDraft(storage, "event", draft("Meetup on Friday", NOW));
		clearDraft(storage, "event");
		expect(readDraft(storage, "event", NOW)).toBeNull();
	});
});
