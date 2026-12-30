import { describe, expect, it } from "bun:test";
import {
	changedFields,
	changedKeys,
	sendChanges,
} from "@updatenight/ui/lib/admin/changed-fields";
import {
	type EntryRow,
	entryToFormValues,
} from "@updatenight/ui/lib/admin/entries";
import {
	type NewsInput,
	type NewsRow,
	newsToFormValues,
} from "@updatenight/ui/lib/admin/news";

const entry: EntryRow = {
	_id: "entry-1",
	aiProcessed: false,
	body: { overview: "What it is", useCases: "Where it helps" },
	categories: ["ai"],
	createdAt: "2026-10-01T08:00:00.000Z",
	description: "A tool.",
	docsUrl: "",
	featured: false,
	homepageUrl: "https://tool.example",
	installSnippet: "",
	kind: "tool",
	name: "Tool",
	pendingRequests: 0,
	pricing: "free",
	publishedAt: undefined,
	repoUrl: "https://code.example/tool",
	slug: "tool",
	status: "published",
	tagline: "Old tagline",
	tags: ["one"],
};

const story: NewsRow = {
	_id: "news-1",
	aiProcessed: false,
	createdAt: "2026-10-01T08:00:00.000Z",
	postedAt: "2026-10-01T17:45:12.000Z",
	sourceName: "The Paper",
	sourceUrl: "https://paper.example/story",
	status: "published",
	summary: "What happened.",
	title: "A story",
	topics: ["ai"],
};

describe("the changes of an admin edit form", () => {
	it("holds only the fields the admin changed", () => {
		const opened = entryToFormValues(entry);
		expect(
			changedFields(opened, {
				...opened,
				bodyOverview: "New words",
				tags: "one, two",
			})
		).toEqual({ bodyOverview: "New words", tags: "one, two" });
	});

	it("keeps the time of a story whose date nobody touched", () => {
		const opened = newsToFormValues(story);
		expect(changedFields(opened, { ...opened, title: "Better title" })).toEqual(
			{ title: "Better title" }
		);
	});

	it("tells an emptied field and a changed list from an untouched one", () => {
		const opened = { countries: ["DE"], link: "https://a.example", name: "A" };
		expect(changedKeys(opened, { ...opened, countries: ["DE"] })).toEqual([]);
		expect(
			changedFields(opened, { countries: ["DE", "FR"], link: "", name: "A" })
		).toEqual({ countries: ["DE", "FR"], link: "" });
	});

	it("sends nothing when nothing changed", async () => {
		const sent: unknown[] = [];
		const update = (patch: unknown) => {
			sent.push(patch);
			return Promise.resolve({ ok: false, error: "Refused" });
		};
		const opened = newsToFormValues(story);
		expect(await sendChanges(opened, { ...opened }, update)).toEqual({
			ok: true,
		});
		expect(sent).toEqual([]);
		const taken: NewsInput = { ...opened, status: "draft" };
		expect(await sendChanges(opened, taken, update)).toEqual({
			ok: false,
			error: "Refused",
		});
		expect(sent).toEqual([{ status: "draft" }]);
	});
});
