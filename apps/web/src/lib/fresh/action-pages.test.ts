import { describe, expect, test } from "bun:test";
import { loadDirectoryPage } from "@/app/directory/actions";
import { loadNewsPage } from "@/app/news/actions";
import { loadStoriesPage } from "@/app/publishers/[slug]/actions";

// An open tab of an older build asks for more cards after a deploy. The
// answer is null at once, before anything is read: the list then offers a
// reload (src/components/infinite-list.tsx).
describe("a page of another build gets no cards", () => {
	const OLD = "an-older-build";

	test("directory", async () => {
		expect(await loadDirectoryPage(OLD, { type: "tools" }, 2)).toBeNull();
	});

	test("news", async () => {
		expect(
			await loadNewsPage(OLD, undefined, undefined, undefined, 2)
		).toBeNull();
	});

	test("stories of a publisher", async () => {
		expect(await loadStoriesPage(OLD, "techcrunch", undefined, 2)).toBeNull();
	});

	test("a page from before the build was sent along", async () => {
		// Its first argument is the filter, not a build.
		expect(
			await loadStoriesPage("techcrunch", 2, undefined, undefined)
		).toBeNull();
	});
});
