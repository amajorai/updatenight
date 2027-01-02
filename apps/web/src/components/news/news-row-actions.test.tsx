import { afterEach, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
let search = "";
mock.module("next/navigation", () => ({
	usePathname: () => "/news",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(search),
}));

let signedIn = false;
mock.module("@/src/lib/use-viewer", () => ({
	useViewer: () => ({ signedIn, viewer: null }),
}));

// What the row hands to the shared like and reply buttons.
const given: Record<string, unknown>[] = [];
const itemActions = await import("@/src/components/community/item-actions");
const RealItemActions = itemActions.ItemActions;
mock.module("@/src/components/community/item-actions", () => ({
	ItemActions: (props: Parameters<typeof RealItemActions>[0]) => {
		given.push({ ...props });
		return <RealItemActions {...props} />;
	},
}));

const { NewsRowActions } = await import("./news-row-actions");
const { NewsCard, NewsLead } = await import("./news-card");

const STORY = {
	_id: "65f0c0ffee00000000000001",
	postedAt: "2026-12-01T08:00:00.000Z",
	sourceName: "Some Blog",
	sourceUrl: "https://someblog.example/post",
	summary: "",
	title: "A story",
};

const REPLIES_HREF = `href="/news/${STORY._id}#replies"`;

afterEach(() => {
	given.length = 0;
	search = "";
	signedIn = false;
});

describe("likes and replies in a news list", () => {
	test("a card and the top story have a like button and lead to the replies", () => {
		for (const html of [
			renderToStaticMarkup(<NewsCard story={STORY} />),
			renderToStaticMarkup(<NewsLead story={STORY} />),
		]) {
			expect(html).toContain('aria-pressed="false"');
			expect(html).toContain(REPLIES_HREF);
			// Save stands right after Send, as under a post.
			expect(html.indexOf(">Share</span>")).toBeGreaterThan(
				html.indexOf(REPLIES_HREF)
			);
			expect(html.indexOf('aria-label="Save story"')).toBeGreaterThan(
				html.indexOf(">Share</span>")
			);
			// The title still opens the source.
			expect(html).toContain("https://someblog.example/post?ref=updatenight");
		}
	});

	test("a visitor comes back to the same list with its filters", () => {
		search = "category=launch&page=2";
		renderToStaticMarkup(<NewsRowActions story={STORY} />);
		expect(given[0]).toMatchObject({
			authenticated: false,
			returnTo: "/news?category=launch&page=2",
			type: "news",
		});
	});

	test("without filters the way back is the plain address", () => {
		signedIn = true;
		renderToStaticMarkup(<NewsRowActions story={STORY} />);
		expect(given[0]).toMatchObject({ authenticated: true, returnTo: "/news" });
	});
});
