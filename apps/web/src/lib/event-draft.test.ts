import { describe, expect, test } from "bun:test";
import {
	dropEventDraft,
	type EventDraft,
	eventDraftOf,
	keepEventDraft,
	parseEventDraft,
	readEventDraft,
	type TabStorage,
} from "./event-draft";

const FIELDS: EventDraft = {
	description: "Build together.",
	mode: "in-person",
	startsAt: "2030-10-01T10:00",
	tags: "AI, ",
	title: " Meetup ",
};

/** The storage of one tab, and what it holds. */
function tab() {
	const held = new Map<string, string>();
	const storage: TabStorage = {
		getItem: (key) => held.get(key) ?? null,
		removeItem: (key) => {
			held.delete(key);
		},
		setItem: (key, value) => {
			held.set(key, value);
		},
	};
	return { held, open: () => storage };
}

/** A browser that blocks storage throws as soon as it is asked for. */
function blocked(): TabStorage {
	throw new Error("SecurityError");
}

describe("what was filled in for an event", () => {
	test("is there again, as typed, until the event is listed", () => {
		const { held, open } = tab();
		expect(readEventDraft("ana", open)).toEqual({});

		expect(keepEventDraft("ana", FIELDS, open)).toBe(true);
		expect(readEventDraft("ana", open)).toEqual(FIELDS);
		expect(readEventDraft("ana", open)).toEqual(FIELDS);

		dropEventDraft(open);
		expect(readEventDraft("ana", open)).toEqual({});
		expect(held.size).toBe(0);
	});

	test("is not given to another account, and is gone after that", () => {
		const { held, open } = tab();
		keepEventDraft("ana", FIELDS, open);

		expect(readEventDraft("ben", open)).toEqual({});
		expect(held.size).toBe(0);
	});

	test("takes only the fields of the form", () => {
		const formData = new FormData();
		formData.set("title", "Meetup");
		formData.set("tags", "");
		formData.set("other", "no");
		expect(eventDraftOf(formData)).toEqual({ tags: "", title: "Meetup" });
	});

	test("ignores a stored value that is not one", () => {
		for (const raw of [null, "", "{", "null", "7", '{"fields":{}}']) {
			expect(parseEventDraft(raw, "ana")).toBeNull();
		}
		expect(parseEventDraft('{"owner":"ana"}', "ana")).toEqual({});
		expect(
			parseEventDraft(
				'{"owner":"ana","fields":{"title":7,"prize":"Swag","x":"y"}}',
				"ana"
			)
		).toEqual({ prize: "Swag" });
	});

	test("a browser without storage only forgets", () => {
		expect(readEventDraft("ana", blocked)).toEqual({});
		expect(keepEventDraft("ana", FIELDS, blocked)).toBe(false);
		expect(() => dropEventDraft(blocked)).not.toThrow();
	});
});
