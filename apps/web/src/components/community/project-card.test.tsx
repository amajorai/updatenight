import { describe, expect, test } from "bun:test";
import type { ShowcaseProject } from "@updatenight/types";
import { renderToStaticMarkup } from "react-dom/server";
import { ProjectCard } from "./project-card";

const PROJECT: ShowcaseProject = {
	category: "Developer tools",
	coverStyle: "blue",
	createdAt: "2026-12-01T08:00:00.000Z",
	description: "What it does.",
	id: "p1",
	owner: { handle: "ada", name: "Ada" },
	tagline: "One line.",
	tags: [],
	title: "Night Shift",
	type: "tool",
};

describe("the title of a project card", () => {
	test("is an h3 under the heading of a section", () => {
		const html = renderToStaticMarkup(<ProjectCard project={PROJECT} />);
		expect(html).toContain("<h3");
		expect(html).not.toContain("<h2");
	});

	test("is an h2 where the page has no section heading, as on a profile", () => {
		const html = renderToStaticMarkup(
			<ProjectCard headingLevel="h2" project={PROJECT} />
		);
		expect(html).toContain("<h2");
		expect(html).not.toContain("<h3");
	});
});
