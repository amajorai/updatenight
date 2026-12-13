import { describe, expect, test } from "bun:test";
import { buildCaption } from "./captions";
import { newsShareSubject, postShareSubject } from "./subjects";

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
