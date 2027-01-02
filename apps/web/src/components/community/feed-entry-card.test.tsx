import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";

// The like button sends a visitor to sign in with the router.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { FeedEntryCard } = await import("./feed-entry-card");

const REPO_ONLY: DiscoveryEntry = {
	_id: "e1",
	categories: ["Audio"],
	featured: false,
	kind: "tool",
	name: "Whisper",
	ogImage: "https://opengraph.githubassets.com/abc/openai/whisper",
	pricing: "open-source",
	slug: "whisper",
	sponsored: false,
	tagline: "Speech recognition",
};

function render(entry: DiscoveryEntry, authenticated?: boolean): string {
	return renderToStaticMarkup(
		<FeedEntryCard authenticated={authenticated} entry={entry} />
	);
}

describe("a tool row in the feed", () => {
	test("Like is a heart and Save is a bookmark after it", () => {
		const html = render(REPO_ONLY, true);
		const like = html.indexOf('aria-label="Like"');
		const save = html.indexOf('aria-label="Save Whisper"');
		expect(like).toBeGreaterThan(-1);
		expect(save).toBeGreaterThan(like);
		expect(html).toContain("lucide-bookmark");
	});

	test("Save stands right after Share, with no button between them", () => {
		const html = render(REPO_ONLY, true);
		const share = html.indexOf(">Share</span>");
		const between = html.slice(
			share,
			html.indexOf('aria-label="Save Whisper"')
		);
		expect(share).toBeGreaterThan(html.indexOf("open the thread"));
		expect(between).not.toContain("aria-pressed");
		expect(between).not.toContain('aria-label="Add reaction"');
	});

	test("without actions it has neither", () => {
		const html = render(REPO_ONLY);
		expect(html).not.toContain('aria-label="Like"');
		expect(html).not.toContain('aria-label="Save Whisper"');
	});

	test("GitHub's card, with the owner's avatar in it, gives way to the repo tile", () => {
		const html = render(REPO_ONLY, true);
		expect(html).not.toContain("opengraph.githubassets.com");
		expect(html).toContain("openai/whisper");
	});

	test("a real picture still shows", () => {
		const html = render(
			{ ...REPO_ONLY, ogImage: "https://acme.dev/og.png" },
			true
		);
		expect(html).toContain(encodeURIComponent("https://acme.dev/og.png"));
	});
});
