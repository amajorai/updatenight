import { describe, expect, test } from "bun:test";
import type { SharedStackItem } from "@updatenight/types/stack";
import { absoluteUrl, serializeJsonLd } from "../json-ld";
import { issueJsonLd, projectJsonLd, stackJsonLd } from "./community-jsonld";

const PROJECT = {
	category: "Developer tools",
	createdAt: "2026-11-02T10:00:00.000Z",
	description: "A longer story about the project.",
	id: "6750aa11bb22cc33dd44ee66",
	owner: { handle: "mara", name: "Mara Chen" },
	tagline: "Plans a week in one line",
	tags: ["cli", "planning"],
	title: "Weekline",
};

const STACK_ID = "abc123";

const stackItem = (
	name: string,
	entry?: Record<string, unknown>
): SharedStackItem => ({
	entry,
	entryId: name,
	href: `/tools/${name.toLowerCase()}`,
	kind: "tool",
	name,
	tagline: "",
});

const ISSUE = {
	preheader: "Five tools and one story.",
	sentAt: "2026-12-05T08:00:00.000Z",
	slug: "weekly-2026-12-05",
	subject: "The week in tools",
};

describe("projectJsonLd", () => {
	test("says what it is, who made it and where it lives", () => {
		const [project, crumbs] = projectJsonLd({
			...PROJECT,
			demoUrl: "https://weekline.example",
		});
		expect(project).toMatchObject({
			"@type": "CreativeWork",
			creator: { name: "Mara Chen", url: absoluteUrl("/people/mara") },
			description: "Plans a week in one line",
			name: "Weekline",
			sameAs: ["https://weekline.example"],
			url: absoluteUrl(`/projects/${PROJECT.id}`),
		});
		expect(crumbs).toMatchObject({
			itemListElement: [
				{ name: "Home" },
				{ item: absoluteUrl("/projects"), name: "Projects" },
				{ name: "Weekline" },
			],
		});
	});

	test("leaves out what the project does not have", () => {
		const text = serializeJsonLd(projectJsonLd({ ...PROJECT, tags: [] }));
		expect(text).not.toContain('"sameAs"');
		expect(text).not.toContain('"keywords"');
	});
});

describe("stackJsonLd", () => {
	test("lists the tools with a page, in order, and skips the others", () => {
		const [list] = stackJsonLd({
			description: "",
			id: STACK_ID,
			items: [stackItem("Bun", {}), stackItem("Gone"), stackItem("Next", {})],
			title: "My stack",
		});
		expect(list).toMatchObject({
			"@type": "ItemList",
			itemListElement: [
				{ name: "Bun", position: 1, url: absoluteUrl("/tools/bun") },
				{ name: "Next", position: 2, url: absoluteUrl("/tools/next") },
			],
			name: "My stack",
			numberOfItems: 2,
			url: absoluteUrl(`/stacks/${STACK_ID}`),
		});
		expect(serializeJsonLd(list)).not.toContain('"description"');
	});
});

describe("issueJsonLd", () => {
	test("is an article by Update Night", () => {
		const [issue] = issueJsonLd(ISSUE);
		expect(issue).toMatchObject({
			"@type": "Article",
			author: { name: "Update Night" },
			datePublished: ISSUE.sentAt,
			description: "Five tools and one story.",
			headline: "The week in tools",
			url: absoluteUrl("/newsletter/weekly-2026-12-05"),
		});
		expect(serializeJsonLd(issue)).not.toContain('"image"');
	});

	test("has its banner, and a headline that is not cut by search", () => {
		const url = "https://example.test/banner.png";
		const [issue] = issueJsonLd({
			...ISSUE,
			banner: { alt: "A desk", height: 630, url, width: 1200 },
			subject: "A very long subject ".repeat(10),
		});
		expect(issue).toMatchObject({
			headline: `${"A very long subject ".repeat(5).trim()} A very...`,
			image: [url],
		});
	});
});
