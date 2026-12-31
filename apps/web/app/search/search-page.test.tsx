import { afterEach, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

// These only work inside a running Next app.
const nextHeaders = await import("next/headers");
mock.module("next/headers", () => ({
	...nextHeaders,
	headers: () => Promise.resolve(new Headers()),
}));
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/search",
	useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

const { default: SearchPage } = await import("./page");

const realFetch = globalThis.fetch;
const TRY_AGAIN = "We could not search right now. Try again in a moment.";

afterEach(() => {
	globalThis.fetch = realFetch;
});

/** The search page for "figma" when the API gives this answer. */
async function pageFor(answer: Response): Promise<string> {
	const give = () => Promise.resolve(answer);
	globalThis.fetch = give as unknown as typeof fetch;
	return renderToStaticMarkup(
		await SearchPage({ searchParams: Promise.resolve({ q: "figma" }) })
	);
}

describe("a search the API refused", () => {
	test("at the search limit the page gives the words of the API", async () => {
		const error =
			"Search limit for visitors reached. Sign in for a higher limit or try again later.";
		const html = await pageFor(
			Response.json({ error, reason: "anonymous_limit" }, { status: 429 })
		);
		expect(html).toContain(error);
		expect(html).toContain("Too many searches");
		// It would only be refused again.
		expect(html).not.toContain("Retry");
		expect(html).not.toContain(TRY_AGAIN);
		expect(html).not.toContain("No results");
	});

	test("a limit without words still says that it is a limit", async () => {
		const html = await pageFor(new Response("<html>", { status: 429 }));
		expect(html).toContain("The search limit is reached. Try again later.");
		expect(html).not.toContain(TRY_AGAIN);
	});

	test("any other fault keeps its own text off the page", async () => {
		const html = await pageFor(
			Response.json({ error: "mongo is down" }, { status: 500 })
		);
		expect(html).toContain(TRY_AGAIN);
		expect(html).toContain("Retry");
		expect(html).not.toContain("mongo is down");
	});
});

test("the search page has one title for screen readers", async () => {
	const html = await pageFor(new Response("<html>", { status: 429 }));
	expect(html.split("<h1")).toHaveLength(2);
	expect(html).toContain('<h1 class="sr-only">Search</h1>');
});
