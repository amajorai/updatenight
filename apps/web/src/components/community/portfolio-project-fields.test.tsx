import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProjectFormFields } from "./portfolio-project-fields";

const COVER_FIELD = /<input[^>]*name="coverStyle"[^>]*>/;
const TYPE_FIELD = /<input[^>]*name="type"[^>]*>/;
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

	test("the type and the frame color start on their first choice", () => {
		const html = renderToStaticMarkup(<ProjectFormFields />);
		expect(html.match(TYPE_FIELD)?.[0]).toContain('value="app"');
		expect(html.match(COVER_FIELD)?.[0]).toContain('value="violet"');
	});
});
