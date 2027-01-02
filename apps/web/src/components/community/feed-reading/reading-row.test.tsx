import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
mock.module("next/navigation", () => ({
	usePathname: () => "/",
	useRouter: () => ({ push: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { ReadingGapContext, ReadingRowsContext } = await import(
	"./reading-context"
);
const { ReadingRow } = await import("./reading-row");
const { ContinueButton } = await import("./continue-button");
const { FeedFoot } = await import("../feed-live/feed-rows");

const rows = (hidden: string[] | null, lineKey: string | null) =>
	renderToStaticMarkup(
		<ReadingRowsContext
			value={{
				hidden: hidden && new Set(hidden),
				lineKey,
				watch: () => () => undefined,
			}}
		>
			<ReadingRow rowKey="post-1">One</ReadingRow>
			<ReadingRow rowKey="post-2">Two</ReadingRow>
		</ReadingRowsContext>
	);

describe("the rows of a tab that keeps the place", () => {
	test("the line stands between the last new row and the one seen before", () => {
		const html = rows(null, "post-2");
		const line = html.indexOf("You&#x27;re all caught up");
		expect(line).toBeGreaterThan(html.indexOf("One"));
		expect(line).toBeLessThan(html.indexOf("Two"));
		expect(rows(null, null)).not.toContain("caught up");
	});

	test("a row the list below shows is not there twice", () => {
		expect(rows(["post-2"], null)).not.toContain("Two");
	});

	test("any other tab shows its rows as they are", () => {
		const html = renderToStaticMarkup(
			<ReadingRow rowKey="post-1">One</ReadingRow>
		);
		expect(html).toBe("One");
	});
});

describe("the button", () => {
	test("has a name, and an X of its own", () => {
		const offer = {
			busy: false,
			onClose: () => undefined,
			onGo: () => undefined,
		};
		const html = renderToStaticMarkup(<ContinueButton offer={offer} />);
		expect(html).toContain("Continue where you left off");
		expect(html).toContain('aria-label="Close"');
		expect(html.match(/<button/g)).toHaveLength(2);
	});
});

describe("the end of the rows over a place far down", () => {
	const foot = (open: boolean | null, status: "idle" | "error") =>
		renderToStaticMarkup(
			<ReadingGapContext
				value={open === null ? null : { hold: () => undefined, open }}
			>
				<FeedFoot
					done={open === null}
					onRetry={() => undefined}
					sentinel={{ current: null }}
					status={status}
				/>
			</ReadingGapContext>
		);

	test("shows the posts in between by a tap", () => {
		expect(foot(true, "idle")).toContain("Show the posts in between");
		expect(foot(true, "error")).toContain("Could not load more. Try again");
	});

	test("is gone once the two lists meet", () => {
		expect(foot(false, "idle")).toBe("");
		expect(foot(null, "idle")).toContain("More lands every night");
	});
});
