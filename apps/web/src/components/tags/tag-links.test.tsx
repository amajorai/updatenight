import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TagLinks } from "./tag-links";

test("every tag links to its own page", () => {
	const html = renderToStaticMarkup(<TagLinks tags={["ai-agents", "mcp"]} />);
	expect(html).toContain('href="/tags/ai-agents"');
	expect(html).toContain('href="/tags/mcp"');
	expect(html).toContain("#ai-agents");
});

test("an item without tags shows nothing", () => {
	expect(renderToStaticMarkup(<TagLinks tags={[]} />)).toBe("");
});
