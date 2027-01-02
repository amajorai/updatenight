import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/library",
	useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
	useSearchParams: () => new URLSearchParams(),
}));

const { LibraryClient } = await import("./library-client");

describe("Saved", () => {
	test("does not look empty when the saves could not be loaded", () => {
		const html = renderToStaticMarkup(
			<LibraryClient
				authenticated
				initialCollections={[]}
				items={{ items: [], nextBefore: null, total: 0 }}
				pageCounts={{ byFolder: {}, unfiled: 0 }}
				pages={null}
				saves={null}
			/>
		);
		expect(html).toContain("We could not load what you saved.");
		expect(html).toContain("Retry");
		expect(html).not.toContain("Nothing saved yet");
	});
});
