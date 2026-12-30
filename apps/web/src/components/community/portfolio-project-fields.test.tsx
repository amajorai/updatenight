import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProjectFormFields } from "./portfolio-project-fields";

const TAGS_FIELD = /<input[^>]*id="project-tags"[^>]*>/;

describe("project form", () => {
	test("the tags field says its limits and never cuts what is pasted", () => {
		const html = renderToStaticMarkup(<ProjectFormFields />);
		const [field] = html.match(TAGS_FIELD) ?? [""];
		expect(html).toContain("Up to 8 tags");
		expect(html).toContain("up to 32 characters");
		expect(field).toContain('aria-describedby="project-tags-hint"');
		expect(field.toLowerCase()).not.toContain("maxlength");
	});
});
