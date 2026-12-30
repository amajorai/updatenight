import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
mock.module("next/navigation", () => ({
	usePathname: () => "/",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { FeedFoot } = await import("./feed-rows");

const foot = (nothing: boolean) =>
	renderToStaticMarkup(
		<FeedFoot
			done={false}
			nothing={nothing}
			onRetry={() => undefined}
			sentinel={{ current: null }}
			status="error"
		/>
	);

describe("the end of the feed after a failure", () => {
	test("says the feed could not load when no row is there", () => {
		expect(foot(true)).toContain("The feed could not load. Try again");
	});

	test("says there is more when rows are there", () => {
		expect(foot(false)).toContain("Could not load more. Try again");
	});
});
