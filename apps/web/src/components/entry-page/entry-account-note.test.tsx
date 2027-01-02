import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
mock.module("next/navigation", () => ({
	useRouter: () => ({ push: () => undefined }),
}));
mock.module("@/src/lib/use-viewer", () => ({
	useViewer: (hint: boolean) => ({ signedIn: hint, viewer: null }),
}));

const { EntryAccountNote } = await import("./entry-account-note");

const ACME = { name: "Acme", slug: "acme" };
const TAGS = /<[^>]+>/g;

const draw = (signedIn: boolean, brand: typeof ACME | null = ACME) =>
	renderToStaticMarkup(
		<EntryAccountNote
			brand={brand}
			entryId="65f0c0ffee00000000000001"
			name="Decepticon"
			signedInHint={signedIn}
		/>
	);

describe("the line about an account on a tool page", () => {
	test("says what it does here, with both parts to press", () => {
		const html = draw(false);
		expect(html.replace(TAGS, "")).toBe(
			"With a free account you can save Decepticon and find it on every device, or follow Acme to see its new tools and news."
		);
		expect(html.match(/<button/g)).toHaveLength(2);
	});

	test("leaves out the publisher of a tool that has none", () => {
		expect(draw(false, null).replace(TAGS, "")).toBe(
			"With a free account you can save Decepticon and find it on every device."
		);
	});

	test("is not there for a member", () => {
		expect(draw(true)).toBe("");
	});
});
