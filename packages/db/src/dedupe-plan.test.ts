import { describe, expect, test } from "bun:test";
import {
	type PlanEntry,
	type PlanStory,
	planEntryCleanup,
	planNewsCleanup,
} from "./dedupe-plan.ts";

function entry(fields: Partial<PlanEntry> & { _id: string }): PlanEntry {
	return {
		kind: "tool",
		name: fields._id,
		slug: fields._id,
		status: "published",
		description: "A real tool that does one thing well.",
		...fields,
	};
}

describe("planEntryCleanup", () => {
	test("keeps the published entry and archives the repeat", () => {
		const plan = planEntryCleanup([
			entry({
				_id: "a",
				name: "Papra",
				homepageUrl: "https://papra.app/en",
				status: "draft",
			}),
			entry({ _id: "b", name: "Papra", homepageUrl: "https://papra.app" }),
		]);
		expect(plan.merges).toHaveLength(1);
		expect(plan.merges[0]?.keep._id).toBe("b");
		expect(plan.merges[0]?.archive.map((e) => e._id)).toEqual(["a"]);
		expect(plan.keys.has("a")).toBe(false);
		expect(plan.keys.get("b")?.length).toBeGreaterThan(0);
	});

	test("prefers the entry a person added, then views, then age", () => {
		const plan = planEntryCleanup([
			entry({
				_id: "scraped",
				homepageUrl: "https://example.dev",
				viewCount: 50,
			}),
			entry({
				_id: "manual",
				homepageUrl: "https://www.example.dev/",
				source: { kind: "manual" },
			}),
		]);
		expect(plan.merges[0]?.keep._id).toBe("manual");
	});

	test("different kinds are never merged", () => {
		const plan = planEntryCleanup([
			entry({ _id: "t", homepageUrl: "https://example.dev" }),
			entry({ _id: "m", kind: "mcp", homepageUrl: "https://example.dev" }),
		]);
		expect(plan.merges).toHaveLength(0);
	});

	test("skips entries already merged", () => {
		const plan = planEntryCleanup([
			entry({ _id: "a", homepageUrl: "https://example.dev" }),
			entry({
				_id: "b",
				homepageUrl: "https://example.dev",
				status: "archived",
				duplicateOf: "a",
			}),
		]);
		expect(plan.merges).toHaveLength(0);
	});

	test("one homepage with two repos is two products", () => {
		const plan = planEntryCleanup([
			entry({
				_id: "chat-ui",
				name: "Chat UI",
				homepageUrl: "https://huggingface.co/chat",
				repoUrl: "https://github.com/huggingface/chat-ui",
			}),
			entry({
				_id: "ml-intern",
				name: "ML Intern",
				homepageUrl: "https://huggingface.co/chat/",
				repoUrl: "https://github.com/huggingface/ml-intern",
			}),
		]);
		expect(plan.merges).toHaveLength(0);
		expect(plan.held).toHaveLength(0);
	});

	test("holds one name on one site with two repos for a person", () => {
		const plan = planEntryCleanup([
			entry({
				_id: "a",
				name: "Agent",
				homepageUrl: "https://acme.dev",
				repoUrl: "https://github.com/acme/agent",
			}),
			entry({
				_id: "b",
				name: "Agent",
				homepageUrl: "https://acme.dev/agent",
				repoUrl: "https://github.com/someone/agent",
			}),
		]);
		expect(plan.merges).toHaveLength(0);
		expect(plan.held).toHaveLength(1);
	});

	test("holds a repeat library that has its own components", () => {
		const plan = planEntryCleanup([
			entry({
				_id: "new",
				kind: "component-library",
				name: "Efferd",
				homepageUrl: "https://efferd.com",
				componentCount: 30,
			}),
			entry({
				_id: "old",
				kind: "component-library",
				name: "Efferd",
				homepageUrl: "https://efferd.com/",
				componentCount: 4,
			}),
		]);
		expect(plan.merges).toHaveLength(0);
		expect(plan.held[0]?.keep._id).toBe("new");
	});

	test("archives clear junk and only counts the softer checks", () => {
		const plan = planEntryCleanup([
			entry({ _id: "junk", name: "Unknown X Post" }),
			entry({ _id: "bare", name: "Bare", description: "" }),
			entry({ _id: "draft", name: "Untitled", status: "draft" }),
			entry({
				_id: "comp",
				kind: "component",
				name: "Not Found",
				description: "",
			}),
		]);
		expect(plan.junk.map((f) => f.entry._id)).toEqual(["junk"]);
		expect(plan.review).toHaveLength(0);
	});

	test("does not rewrite keys that are already stored", () => {
		const first = planEntryCleanup([
			entry({ _id: "a", homepageUrl: "https://example.dev" }),
		]);
		const keys = first.keys.get("a");
		const again = planEntryCleanup([
			entry({ _id: "a", homepageUrl: "https://example.dev", dedupeKeys: keys }),
		]);
		expect(again.keys.size).toBe(0);
	});
});

function story(fields: Partial<PlanStory> & { _id: string }): PlanStory {
	return {
		title: fields._id,
		sourceUrl: `https://${fields._id}.example/post`,
		postedAt: "2026-12-10T00:00:00Z",
		status: "published",
		...fields,
	};
}

describe("planNewsCleanup", () => {
	test("merges the same page and keeps the oldest", () => {
		const merges = planNewsCleanup([
			story({
				_id: "late",
				sourceUrl: "https://blog.example/launch?utm_source=x",
				postedAt: "2026-12-10T05:00:00Z",
			}),
			story({ _id: "early", sourceUrl: "https://blog.example/launch" }),
		]);
		expect(merges).toHaveLength(1);
		expect(merges[0]?.keep._id).toBe("early");
		expect(merges[0]?.archive.map((s) => s._id)).toEqual(["late"]);
	});

	test("merges one story from two outlets and leaves others alone", () => {
		const merges = planNewsCleanup([
			story({
				_id: "verge",
				title: "Anthropic ships Claude Skydive agent for spreadsheets",
				sourceUrl: "https://theverge.com/a",
			}),
			story({
				_id: "tc",
				title: "Claude Skydive agent for spreadsheets ships from Anthropic",
				sourceUrl: "https://techcrunch.com/b",
				postedAt: "2026-12-10T06:00:00Z",
			}),
			story({
				_id: "other",
				title: "Postgres 19 adds native vector columns",
				sourceUrl: "https://postgresql.org/c",
			}),
		]);
		expect(merges).toHaveLength(1);
		expect(merges[0]?.keep._id).toBe("verge");
		expect(merges[0]?.archive.map((s) => s._id)).toEqual(["tc"]);
	});

	test("ignores drafts and stories already merged", () => {
		const merges = planNewsCleanup([
			story({ _id: "a", sourceUrl: "https://blog.example/x" }),
			story({ _id: "b", sourceUrl: "https://blog.example/x", status: "draft" }),
			story({
				_id: "c",
				sourceUrl: "https://blog.example/x",
				duplicateOf: "a",
			}),
		]);
		expect(merges).toHaveLength(0);
	});
});
