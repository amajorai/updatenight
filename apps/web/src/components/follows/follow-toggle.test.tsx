import { describe, expect, mock, test } from "bun:test";
import type { FollowState } from "@updatenight/types";
import { renderToStaticMarkup } from "react-dom/server";

// The hooks of next/navigation only work inside a running Next app.
mock.module("next/navigation", () => ({
	useRouter: () => ({ push: () => undefined }),
}));
mock.module("@/src/lib/use-viewer", () => ({
	useViewer: (hint: boolean) => ({ signedIn: hint, viewer: null }),
}));

const { FollowToggle } = await import("./follow-toggle");

const STATE: FollowState = {
	followed: false,
	followers: 3,
	following: null,
	own: false,
};

const draw = (initial?: FollowState) =>
	renderToStaticMarkup(
		<FollowToggle
			initial={initial}
			kind="publisher"
			name="Acme"
			targetKey="acme"
		/>
	);

describe("FollowToggle", () => {
	test("keeps an empty place until the state is known", () => {
		const html = draw();
		expect(html).toContain("invisible");
		expect(html).toContain("min-w-23");
		expect(html).not.toContain("<button");
	});

	test("offers Follow, and says who it follows", () => {
		const html = draw(STATE);
		expect(html).toContain('aria-label="Follow Acme"');
		expect(html).toContain('aria-pressed="false"');
		expect(html).toContain(">Follow</button>");
		expect(html).toContain("min-w-23");
	});

	test("shows Following once followed", () => {
		const html = draw({ ...STATE, followed: true });
		expect(html).toContain('aria-pressed="true"');
		expect(html).toContain(">Following</button>");
	});

	test("is not there on the viewer's own profile or publisher", () => {
		expect(draw({ ...STATE, own: true })).toBe("");
	});
});
