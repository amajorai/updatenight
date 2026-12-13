import { describe, expect, it } from "bun:test";
import {
	approvalEntry,
	cleanText,
	draftInput,
	rejectInput,
	requestDraft,
	transition,
	uniqueSlug,
	webLink,
} from "./tool-request-state.ts";

describe("transition", () => {
	it("lets an admin approve, reject or edit a waiting request", () => {
		expect(transition("pending", "approve")).toEqual({
			ok: true,
			to: "approved",
		});
		expect(transition("pending", "reject")).toEqual({
			ok: true,
			to: "rejected",
		});
		expect(transition("pending", "edit")).toEqual({ ok: true, to: "pending" });
		// Requests closed before approve and reject existed can still be decided.
		expect(transition("reviewed", "approve")).toEqual({
			ok: true,
			to: "approved",
		});
	});

	it("refuses to decide a request twice", () => {
		expect(transition("approved", "reject")).toEqual({
			ok: false,
			error: "This request was already approved.",
		});
		expect(transition("rejected", "approve")).toEqual({
			ok: false,
			error: "This request was already rejected.",
		});
		expect(transition("approved", "edit").ok).toBe(false);
	});

	it("undoes a decision back to waiting, and only a decision", () => {
		expect(transition("approved", "reopen")).toEqual({
			ok: true,
			to: "pending",
		});
		expect(transition("rejected", "reopen")).toEqual({
			ok: true,
			to: "pending",
		});
		expect(transition("pending", "reopen")).toEqual({
			ok: false,
			error: "This request has not been decided.",
		});
	});
});

describe("uniqueSlug", () => {
	it("takes the first free slug", () => {
		expect(uniqueSlug("Vector Search", new Set())).toBe("vector-search");
		expect(uniqueSlug("Vector Search", new Set(["vector-search"]))).toBe(
			"vector-search-2"
		);
		expect(
			uniqueSlug("Vector Search", new Set(["vector-search", "vector-search-2"]))
		).toBe("vector-search-3");
		expect(uniqueSlug("!!!", new Set())).toBe("entry");
	});
});

describe("cleanText and webLink", () => {
	it("keeps one plain line with no em or en dashes", () => {
		expect(cleanText("Fast — and\n\tsmall – tool", 100)).toBe(
			"Fast, and small, tool"
		);
		expect(cleanText("abcdefghij", 5)).toBe("abcd…");
		expect(cleanText(42, 10)).toBe("");
	});

	it("accepts only http(s) links", () => {
		expect(webLink(" https://example.test/a ")).toBe("https://example.test/a");
		expect(webLink("javascript:alert(1)")).toBeUndefined();
		expect(webLink("nope")).toBeUndefined();
		expect(webLink(undefined)).toBeUndefined();
	});
});

describe("requestDraft", () => {
	it("builds the first draft from what the requester typed", () => {
		expect(
			requestDraft({
				kind: "mcp",
				name: "Repo Server",
				ogTitle: "Repo Server | Home",
				ogDescription: "Serves repositories to agents.",
				url: "https://repo.example.test",
			})
		).toEqual({
			kind: "mcp",
			name: "Repo Server",
			tagline: "Serves repositories to agents.",
			description: "Serves repositories to agents.",
			homepageUrl: "https://repo.example.test",
			categories: [],
			tags: [],
			pricing: "unknown",
		});
	});

	it("falls back to the page title, then the host", () => {
		expect(requestDraft({ ogTitle: "Page", url: "https://a.test" }).name).toBe(
			"Page"
		);
		const bare = requestDraft({ url: "https://www.bare.example.test/x" });
		expect(bare.name).toBe("bare.example.test");
		expect(bare.kind).toBe("tool");
	});
});

describe("draftInput and rejectInput", () => {
	const draft = {
		kind: "tool",
		name: "Vector Search",
		tagline: "Search vectors.",
		homepageUrl: "https://vectors.example.test",
	};

	it("accepts a minimal draft and fills the defaults", () => {
		expect(draftInput.parse(draft)).toEqual({
			...draft,
			kind: "tool",
			description: "",
			repoUrl: undefined,
			docsUrl: undefined,
			categories: [],
			tags: [],
			pricing: "unknown",
		});
	});

	it("refuses a draft without a tagline or with a script link", () => {
		expect(draftInput.safeParse({ ...draft, tagline: " " }).success).toBe(
			false
		);
		expect(
			draftInput.safeParse({ ...draft, homepageUrl: "javascript:alert(1)" })
				.success
		).toBe(false);
		expect(
			draftInput.safeParse({ ...draft, repoUrl: "file:///etc/passwd" }).success
		).toBe(false);
		expect(draftInput.safeParse({ ...draft, kind: "component" }).success).toBe(
			false
		);
	});

	it("needs a real reason to reject", () => {
		expect(rejectInput.safeParse({ reason: " no" }).success).toBe(false);
		expect(rejectInput.parse({ reason: "  Not an AI tool. " })).toEqual({
			reason: "Not an AI tool.",
		});
		expect(rejectInput.safeParse({ reason: "x".repeat(301) }).success).toBe(
			false
		);
	});
});

describe("approvalEntry", () => {
	it("publishes the draft as a manual entry that points back to the request", () => {
		const now = new Date("2026-12-13T02:00:00Z");
		const entry = approvalEntry(
			{
				kind: "tool",
				name: "Vector Search",
				tagline: "Search vectors.",
				description: "",
				homepageUrl: "https://vectors.example.test",
				categories: [],
				tags: ["search"],
				pricing: "free",
			},
			{ id: "req1", ogImage: "javascript:alert(1)" },
			"vector-search",
			now
		);
		expect(entry).toMatchObject({
			kind: "tool",
			slug: "vector-search",
			status: "published",
			publishedAt: now,
			source: { kind: "manual", ref: "tool-request:req1" },
		});
		expect("ogImage" in entry).toBe(false);
		expect("repoUrl" in entry).toBe(false);
	});
});
