import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { STUDIO_GRID } from "./share-studio";
import { StudioCaption } from "./share-studio-caption";

const PILL_LIST = /<div[^>]*aria-label="Caption for"[^>]*>/;
const CLASS_ATTR = /class="([^"]*)"/;

describe("share studio layout", () => {
	test("on phones card and caption share one column no wider than the drawer", () => {
		const classes = STUDIO_GRID.split(" ");
		expect(classes).toContain("grid-cols-[minmax(0,1fr)]");
		expect(classes).toContain("sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]");
	});

	test("the pill row scrolls sideways on phones and only wraps from 640px", () => {
		const html = renderToStaticMarkup(
			<StudioCaption
				network="x"
				onChange={() => undefined}
				onNetworkChange={() => undefined}
				text="Patchnote on Update Night"
				url="https://app.updatenight.com/tools/patchnote"
			/>
		);
		const list = html.match(PILL_LIST)?.[0];
		expect(list).toBeDefined();
		const classes = (list?.match(CLASS_ATTR)?.[1] ?? "").split(" ");
		expect(classes).toContain("overflow-x-auto");
		expect(classes).not.toContain("flex-wrap");
		expect(classes).toContain("sm:flex-wrap");
	});
});
