import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PostMedia } from "./post-media";

const photo = (n: number, alt = `Desk ${n}`) => ({
	alt,
	height: 900,
	url: `https://media.example.com/posts/u1/${n}.webp`,
	width: 1200,
});

const draw = (count: number, body = "Hello") =>
	renderToStaticMarkup(
		<PostMedia
			author="Ada Lovelace"
			body={body}
			photos={Array.from({ length: count }, (_, index) => photo(index + 1))}
		/>
	);

const pictures = (html: string) => html.match(/<img /g)?.length ?? 0;

describe("the media of a post", () => {
	test("a post of words only draws nothing", () => {
		expect(draw(0)).toBe("");
		expect(
			renderToStaticMarkup(<PostMedia author="Ada" body="No photos" />)
		).toBe("");
	});

	test("one photo stands on its own, whole", () => {
		const html = draw(1);
		expect(pictures(html)).toBe(1);
		expect(html).toContain("un-car-single");
		expect(html).not.toContain("grid-cols-2");
	});

	test("two to four photos share a grid, each one a button to the viewer", () => {
		for (const count of [2, 3, 4]) {
			const html = draw(count);
			expect(pictures(html)).toBe(count);
			expect(html.match(/<button/g)?.length).toBe(count);
			expect(html).toContain("grid-cols-2");
			expect(html).not.toContain("un-car");
		}
	});

	test("keeps the author's order and descriptions, and names a photo without one", () => {
		const html = renderToStaticMarkup(
			<PostMedia
				author="Ada Lovelace"
				body=""
				photos={[photo(2), photo(1, " ")]}
			/>
		);
		expect(html.indexOf("/2.webp")).toBeLessThan(html.indexOf("/1.webp"));
		expect(html).toContain('alt="Desk 2"');
		expect(html).toContain('alt="Photo 2 of 2 from Ada Lovelace"');
	});

	test("a linked video keeps its place under a grid of photos", () => {
		const html = draw(2, "Watch https://youtu.be/dQw4w9WgXcQ");
		expect(html).toContain("grid-cols-2");
		expect(html).toContain("un-car");
	});
});
