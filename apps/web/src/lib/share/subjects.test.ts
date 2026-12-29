import { describe, expect, test } from "bun:test";
import { buildCaption } from "./captions";
import {
	entryShareSubject,
	newsShareSubject,
	personShareSubject,
	postShareSubject,
	projectShareSubject,
} from "./subjects";

describe("postShareSubject", () => {
	test("the post's plain words, its author and its card", () => {
		const subject = postShareSubject({
			author: { name: "Mara Chen" },
			body: "Shipped **dark mode** today. [Try it](https://example.test)",
			id: "6750aa11bb22cc33dd44ee66",
		});
		expect(subject).toEqual({
			byline: "Mara Chen",
			card: "/og/post/6750aa11bb22cc33dd44ee66",
			kind: "post",
			path: "/posts/6750aa11bb22cc33dd44ee66",
			text: "Shipped dark mode today. Try it",
			title: "Mara Chen",
		});
		expect(buildCaption("plain", subject, "https://u.test/p")).toBe(
			'"Shipped dark mode today. Try it"\n\nMara Chen on Update Night\nhttps://u.test/p'
		);
	});

	test("an article is its title, on its own page", () => {
		const subject = postShareSubject({
			article: {
				cover: null,
				excerpt: "It took a year.",
				readingMinutes: 4,
				title: "How we shipped dark mode",
			},
			author: { name: "Mara Chen" },
			body: "How we shipped dark mode\n\nIt took a year.",
			id: "6750aa11bb22cc33dd44ee66",
		});
		expect(subject.path).toBe("/articles/6750aa11bb22cc33dd44ee66");
		expect(subject.text).toBe("How we shipped dark mode");
		expect(subject.card).toBe("/og/post/6750aa11bb22cc33dd44ee66");
	});
});

describe("newsShareSubject", () => {
	test("the outlet's name, else the source name", () => {
		const base = {
			_id: "6750aa11bb22cc33dd44ee55",
			sourceName: "theverge.com",
			summary: "Faster and cheaper.",
			title: "A faster model",
		};
		expect(
			newsShareSubject({ ...base, outlet: { name: "The Verge" } })
		).toEqual({
			byline: "The Verge",
			card: "/og/news/6750aa11bb22cc33dd44ee55",
			kind: "news",
			path: "/news/6750aa11bb22cc33dd44ee55",
			text: "Faster and cheaper.",
			title: "A faster model",
		});
		expect(newsShareSubject(base).byline).toBe("theverge.com");
	});
});

describe("entryShareSubject", () => {
	test("each kind gets its own page and card", () => {
		const entry = {
			brand: { name: "Harbor Labs" },
			name: "Harbor",
			slug: "harbor",
			tagline: "Run agents in a sandbox.",
		};
		expect(entryShareSubject("mcp", entry)).toEqual({
			byline: "Harbor Labs",
			card: "/og/mcp/harbor",
			kind: "mcp",
			path: "/mcp/harbor",
			text: "Run agents in a sandbox.",
			title: "Harbor",
		});
		expect(entryShareSubject("library", entry).path).toBe("/libraries/harbor");
		expect(entryShareSubject("skill", entry).path).toBe("/skills/harbor");
		expect(entryShareSubject("tool", { ...entry, brand: null }).byline).toBe(
			undefined
		);
	});
});

describe("projectShareSubject", () => {
	test("the project by its builder, with its own card", () => {
		const subject = projectShareSubject({
			id: "6750aa11bb22cc33dd44ee77",
			owner: { name: "Mei Tan" },
			tagline: "Changelogs that write themselves",
			title: "Patchnote",
		});
		expect(subject).toEqual({
			byline: "Mei Tan",
			card: "/og/project/6750aa11bb22cc33dd44ee77",
			kind: "project",
			path: "/projects/6750aa11bb22cc33dd44ee77",
			text: "Changelogs that write themselves",
			title: "Patchnote",
		});
		expect(buildCaption("plain", subject, "https://u.test/j")).toBe(
			"Patchnote by Mei Tan\n\nChangelogs that write themselves\n\nOn Update Night\nhttps://u.test/j"
		);
	});
});

describe("personShareSubject", () => {
	test("the name and headline, and a handle kept to one path segment", () => {
		expect(
			personShareSubject({
				displayName: "Mei Tan",
				handle: "mei",
				headline: "Designs developer tools",
			})
		).toEqual({
			card: "/og/person/mei",
			kind: "person",
			path: "/people/mei",
			text: "Designs developer tools",
			title: "Mei Tan",
		});
		expect(personShareSubject({ displayName: "X", handle: "a/b" }).card).toBe(
			"/og/person/a%2Fb"
		);
	});
});
