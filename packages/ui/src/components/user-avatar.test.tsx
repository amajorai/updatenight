import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AvatarLetter, UserAvatar } from "./user-avatar";

describe("user avatar", () => {
	test("shows the person's own picture", () => {
		const html = renderToStaticMarkup(
			<UserAvatar image="https://example.com/ada.png" name="Ada" />
		);
		expect(html).toContain('src="https://example.com/ada.png"');
		expect(html).toContain('alt="Ada"');
	});

	test("the letter keeps the name, the size and the shape", () => {
		const html = renderToStaticMarkup(
			<AvatarLetter className="size-10 rounded-xl" name=" ada" />
		);
		expect(html).toContain(">A</text>");
		expect(html).toContain('aria-label=" ada"');
		expect(html).toContain("size-10 rounded-xl");
		expect(html).not.toContain("rounded-full");
	});

	test("a name without letters still shows something", () => {
		expect(renderToStaticMarkup(<AvatarLetter name="" />)).toContain(
			">?</text>"
		);
		expect(renderToStaticMarkup(<AvatarLetter name="🦊 fox" />)).toContain(
			">🦊</text>"
		);
	});
});
