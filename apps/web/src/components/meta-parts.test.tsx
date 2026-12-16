import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MetaParts, shownParts } from "./meta-parts";

const DOT = '<span aria-hidden="true">·</span>';

describe("shownParts", () => {
	test("drops empty parts and keeps the rest in order", () => {
		expect(shownParts([null, "a", false, "", undefined, "b", true])).toEqual([
			"a",
			"b",
		]);
	});

	test("keeps zero, which is a value to show", () => {
		expect(shownParts([0, "views"])).toEqual([0, "views"]);
	});
});

describe("MetaParts", () => {
	test("puts one dot between each two parts", () => {
		expect(
			renderToStaticMarkup(
				<p>
					<MetaParts>
						<span>Outlet</span>
						<span>1h ago</span>
						<span>1 view</span>
					</MetaParts>
				</p>
			)
		).toBe(
			`<p><span>Outlet</span>${DOT}<span>1h ago</span>${DOT}<span>1 view</span></p>`
		);
	});

	test("an empty part at the start leaves no leading dot", () => {
		expect(
			renderToStaticMarkup(
				<p>
					<MetaParts>
						{false}
						<span>1h ago</span>
						<span>1 view</span>
					</MetaParts>
				</p>
			)
		).toBe(`<p><span>1h ago</span>${DOT}<span>1 view</span></p>`);
	});

	test("an empty part in the middle leaves no double dot", () => {
		const origin: string | undefined = undefined;
		expect(
			renderToStaticMarkup(
				<p>
					<MetaParts>
						<span>Outlet</span>
						<span>1h ago</span>
						{origin && <span>{origin}</span>}
						{null}
						<span>1 view</span>
					</MetaParts>
				</p>
			)
		).toBe(
			`<p><span>Outlet</span>${DOT}<span>1h ago</span>${DOT}<span>1 view</span></p>`
		);
	});

	test("an empty part at the end leaves no trailing dot", () => {
		const views = 0;
		expect(
			renderToStaticMarkup(
				<p>
					<MetaParts>
						<span>Outlet</span>
						<span>1h ago</span>
						{views > 0 && <span>{views} views</span>}
						{""}
					</MetaParts>
				</p>
			)
		).toBe(`<p><span>Outlet</span>${DOT}<span>1h ago</span></p>`);
	});

	test("one part has no dot, no parts render nothing", () => {
		expect(
			renderToStaticMarkup(
				<p>
					<MetaParts>
						{false}
						<span>Outlet</span>
						{null}
					</MetaParts>
				</p>
			)
		).toBe("<p><span>Outlet</span></p>");
		expect(
			renderToStaticMarkup(
				<p>
					<MetaParts>
						{false}
						{undefined}
					</MetaParts>
				</p>
			)
		).toBe("<p></p>");
	});

	test("the dot takes the given class", () => {
		expect(
			renderToStaticMarkup(
				<MetaParts separatorClassName="text-foreground/30">
					<b>a</b>
					<b>b</b>
				</MetaParts>
			)
		).toBe(
			'<b>a</b><span aria-hidden="true" class="text-foreground/30">·</span><b>b</b>'
		);
	});
});
