import { describe, expect, it } from "bun:test";
import type { AdminEventInput, AdminEventRow } from "./actions";
import {
	type EventFormValues,
	eventChanges,
	eventInput,
	eventToForm,
} from "./events-helpers.ts";

const ZONE = "Asia/Singapore";

const event: AdminEventRow = {
	description: "Build something in a week.",
	endsAt: "2030-02-08T10:00:30.000Z",
	id: "event-1",
	location: "Online",
	mode: "online",
	organizerHandle: "updatenight",
	organizerName: "Update Night",
	participantCount: 3,
	prize: "Stickers",
	registrationUrl: "https://example.test/join",
	startsAt: "2030-02-01T10:00:30.000Z",
	status: "published",
	tags: ["ai", "build"],
	title: "Build week",
	type: "challenge",
};

function changesOf(edit: Partial<EventFormValues>) {
	const values = { ...eventToForm(event, ZONE), ...edit };
	const input = eventInput(values, ZONE) as AdminEventInput;
	return eventChanges(event, values, input, ZONE);
}

describe("an edit of an event", () => {
	it("sends only the fields the admin changed", () => {
		expect(changesOf({})).toEqual({});
		expect(changesOf({ title: "Build month" })).toEqual({
			title: "Build month",
		});
		const moved = changesOf({ endsAt: "2030-02-09T18:00", tags: "ai, ship" });
		expect(moved).toEqual({
			endsAt: "2030-02-09T10:00:00.000Z",
			tags: ["ai", "ship"],
		});
	});

	it("sends an emptied link as an empty text", () => {
		expect(changesOf({ registrationUrl: "" })).toEqual({ registrationUrl: "" });
	});
});
