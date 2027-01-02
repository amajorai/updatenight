import { describe, expect, mock, test } from "bun:test";
import type { CommunityPost } from "@updatenight/types";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { PostActionRow } = await import("./action-row");
const { SaveMark } = await import("@/src/components/motion/save-mark");

const POST = {
	author: { handle: "nell", name: "Nell" },
	body: "Shipped",
	createdAt: "2026-06-01T12:00:00.000Z",
	id: "66db00000000000000000001",
	liked: true,
	likeCount: 1234,
	replyCount: 2,
	replyToId: null,
	rootId: null,
	tags: [],
	target: null,
	type: "build-update",
	viewCount: 9,
} as unknown as CommunityPost;

const row = (post: CommunityPost) =>
	renderToStaticMarkup(
		<PostActionRow
			authenticated
			kind="Build update"
			like={{ likeCount: 1234, liked: true, toggle: () => undefined }}
			mine={false}
			post={post}
			reactions={null}
			replyHref="/posts/1"
			returnTo="/"
		/>
	);

describe("the buttons under a post", () => {
	test("are like, comment, send and save, then what there is to read", () => {
		const html = row(POST);
		const places = [
			'aria-label="Like, 1,234 likes"',
			"open the thread",
			">Share</span>",
			'aria-label="Save post"',
			"Build update",
		].map((mark) => html.indexOf(mark));
		expect(places).not.toContain(-1);
		expect(places).toEqual([...places].sort((a, b) => a - b));
	});

	test("name what they save", () => {
		expect(row({ ...POST, type: "reply" })).toContain(
			'aria-label="Save reply"'
		);
		expect(
			row({ ...POST, article: { title: "How we ship" } } as CommunityPost)
		).toContain('aria-label="Save article"');
	});
});

describe("the bookmark", () => {
	test("springs for a save made here, not for one that loads saved", () => {
		const mark = (saved: boolean, saves: number) =>
			renderToStaticMarkup(<SaveMark saved={saved} saves={saves} />);
		expect(mark(true, 1)).toContain("data-pop");
		expect(mark(true, 0)).not.toContain("data-pop");
		expect(mark(false, 1)).not.toContain("data-pop");
		expect(mark(true, 0)).toContain('fill="currentColor"');
		expect(mark(false, 0)).toContain('fill="none"');
	});
});
