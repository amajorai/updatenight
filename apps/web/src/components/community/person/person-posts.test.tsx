import { describe, expect, mock, test } from "bun:test";
import type { CommunityPost } from "@updatenight/types";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
mock.module("next/navigation", () => ({
	usePathname: () => "/people/ada",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { PersonPosts } = await import("./person-posts");

const POST = {
	author: { handle: "ada", name: "Ada" },
	body: "Shipped",
	createdAt: "2026-06-01T12:00:00.000Z",
	id: "66db00000000000000000001",
	liked: false,
	likeCount: 1,
	replyCount: 0,
	replyToId: null,
	rootId: null,
	tags: [],
	target: null,
	type: "build-update",
} as CommunityPost;

const page = (total: number) =>
	renderToStaticMarkup(
		<PersonPosts
			handle="ada"
			list="posts"
			posts={[POST]}
			signedIn
			total={total}
		/>
	);

describe("a person's posts", () => {
	test("end with Show more while the tab counts more", () => {
		expect(page(2)).toContain("Show more");
	});

	test("end without it when all of them are there", () => {
		const html = page(1);
		expect(html).toContain("Shipped");
		expect(html).not.toContain("Show more");
	});

	test("show the photos of a post above its words, as the feed does", () => {
		const url = "https://media.example.com/posts/u1/desk.webp";
		const html = renderToStaticMarkup(
			<PersonPosts
				handle="ada"
				list="posts"
				posts={[
					{
						...POST,
						attachments: [
							{ alt: "My desk", height: 900, id: "1", url, width: 1200 },
						],
					},
				]}
				signedIn
				total={1}
			/>
		);
		expect(html).toContain('alt="My desk"');
		expect(html.indexOf("My desk")).toBeLessThan(html.indexOf("Shipped"));
		expect(page(1)).not.toContain("<img ");
	});

	test("have the buttons of the feed: like, comment, send and save", () => {
		const html = page(1);
		const at = [
			'aria-label="Like, 1 like"',
			"open the thread",
			">Share</span>",
			'aria-label="Save post"',
		].map((mark) => html.indexOf(mark));
		expect(at).not.toContain(-1);
		expect(at).toEqual(at.toSorted((one, other) => one - other));
	});

	test("have no buttons while a post is held", () => {
		const html = renderToStaticMarkup(
			<PersonPosts
				handle="ada"
				list="posts"
				posts={[{ ...POST, held: { reason: "link" } }]}
				signedIn
				total={1}
			/>
		);
		expect(html).toContain("Shipped");
		expect(html).not.toContain("data-action-row");
	});
});
