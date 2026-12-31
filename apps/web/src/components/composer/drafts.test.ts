import { describe, expect, test } from "bun:test";
import {
	attemptFor,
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
const PHOTO = {
	alt: "The new page",
	id: "photo-1",
	name: "page.png",
	url: "https://files.example.test/photo-1.png",
};

describe("the key of a sending", () => {
	test("stays for the same content and changes with it", () => {
		let made = 0;
		const makeKey = () => {
			made += 1;
			return `key-${made}`;
		};
		const first = attemptFor(null, "Shipped it.", makeKey);
		expect(first).toEqual({ content: "Shipped it.", key: "key-1" });
		expect(attemptFor(first, "Shipped it.", makeKey)).toBe(first);
		expect(attemptFor(first, "Shipped it!", makeKey).key).toBe("key-2");
	});

	test("comes back with the draft after a reload", () => {
		const storage = memoryStorage();
		const attempt = { content: "hello", key: "key-1" };
		writeDraft(storage, "feed", { ...draft("hello", NOW), attempt });
		expect(readDraft(storage, "feed", NOW)?.attempt).toEqual(attempt);
	});

	test("one that cannot be read is dropped, the words stay", () => {
		const read = parseDraft(
			JSON.stringify({ ...draft("hello", NOW), attempt: { key: 7 } })
		);
		expect(read?.markdown).toBe("hello");
		expect(read?.attempt).toBeUndefined();
	});
});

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
			owner: null,
			photos: [],
			projectId: null,
			replyTo: null,
			savedAt: 1,
			savedKey: null,
		});
	});

	test("the reactions switch is kept when it is on", () => {
		const storage = memoryStorage();
		writeDraft(storage, "feed", { ...draft("Hi", NOW), allowReactions: true });
		expect(readDraft(storage, "feed", NOW)?.allowReactions).toBe(true);
		writeDraft(storage, "feed", draft("Hi", NOW));
		expect(readDraft(storage, "feed", NOW)?.allowReactions).toBeFalsy();
	});

	test("every kind of box gets its own words back", () => {
		const storage = memoryStorage();
		const places = ["feed", "post:p1", "reply:r1", "item:news:n1"];
		for (const place of places) {
			writeDraft(storage, place, draft(`Words for ${place}`, NOW));
		}
		expect(
			places.map((place) => readDraft(storage, place, NOW)?.markdown)
		).toEqual(places.map((place) => `Words for ${place}`));
	});

	test("keeps the options, the uploaded photos and the saved draft it is", () => {
		const storage = memoryStorage();
		writeDraft(storage, "feed", {
			...draft("Out now", NOW),
			kind: "launch",
			photos: [PHOTO, { ...PHOTO, id: "photo-2", saved: true }],
			projectId: "project-1",
			savedKey: "key-1",
		});
		const read = readDraft(storage, "feed", NOW);
		expect(read?.kind).toBe("launch");
		expect(read?.projectId).toBe("project-1");
		expect(read?.photos).toEqual([
			PHOTO,
			{ ...PHOTO, id: "photo-2", saved: true },
		]);
		expect(read?.savedKey).toBe("key-1");
	});

	test("keeps a draft that is only a photo", () => {
		const storage = memoryStorage();
		writeDraft(storage, "feed", { ...draft("", NOW), photos: [PHOTO] });
		expect(readDraft(storage, "feed", NOW)?.photos).toEqual([PHOTO]);
	});

	test("remembers that a photo was still uploading", () => {
		const storage = memoryStorage();
		writeDraft(storage, "feed", { ...draft("", NOW), hadPhotos: true });
		expect(readDraft(storage, "feed", NOW)?.hadPhotos).toBe(true);
	});

	test("leaves out photos that do not outlive the page", () => {
		const photos = [{ ...PHOTO, url: "blob:https://example.test/1" }, PHOTO, 3];
		const raw = JSON.stringify({ ...draft("hi", NOW), photos });
		expect(parseDraft(raw)?.photos).toEqual([PHOTO]);
	});

	test("never shows a draft to another account on the same browser", () => {
		const storage = memoryStorage();
		writeDraft(storage, "feed", { ...draft("Ada's words", NOW), owner: "ada" });
		writeDraft(storage, "post:p1", draft("From before owners", NOW));

		expect(readDraft(storage, "feed", NOW, "ben")).toBeNull();
		expect(readDraft(storage, "feed", NOW, "ada")?.markdown).toBe(
			"Ada's words"
		);
		pruneDrafts(storage, NOW, "ben");
		expect(storage.map.has(draftKey("feed"))).toBe(false);
		expect(readDraft(storage, "post:p1", NOW, "ben")?.markdown).toBe(
			"From before owners"
		);
	});

	test("clearDraft removes the place", () => {
		const storage = memoryStorage();
		writeDraft(storage, "event", draft("Meetup on Friday", NOW));
		clearDraft(storage, "event");
		expect(readDraft(storage, "event", NOW)).toBeNull();
	});
});
