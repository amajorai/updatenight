import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RepoTile } from "./entry-card-media";

describe("RepoTile", () => {
	const repo = { owner: "acme", repo: "rocket" };

	test("shows the name and owner/repo, not the avatar a second time", () => {
		// React marks the joins of text pieces with empty comments.
		const html = renderToStaticMarkup(
			<RepoTile name="Rocket" repo={repo} stars={1234} />
		).replaceAll("<!-- -->", "");
		expect(html).toContain(">Rocket<");
		expect(html).toContain("acme/rocket");
		// One img only: the blurred wash of the avatar's colours.
		expect(html.match(/<img /g)).toHaveLength(1);
		expect(html).toContain("blur");
	});

	test("leaves the stars out when there are none", () => {
		const html = renderToStaticMarkup(<RepoTile name="Rocket" repo={repo} />);
		expect(html).not.toContain("<svg");
	});
});
