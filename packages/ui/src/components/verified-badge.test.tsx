import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { EntryBadge } from "./entry-badge";
import { VERIFIED_TINT, VerifiedBadge, VerifiedMark } from "./verified-badge";

test("the mark has words for people who cannot see it", () => {
	const html = renderToStaticMarkup(<VerifiedMark domain="acme.com" />);
	expect(html).toContain('aria-label="Verified on acme.com"');
	expect(html).toContain('role="img"');
	expect(renderToStaticMarkup(<VerifiedMark />)).toContain(
		'aria-label="Verified"'
	);
});

test("the pill names the domain when there is one", () => {
	expect(renderToStaticMarkup(<VerifiedBadge domain="acme.com" />)).toContain(
		"Verified · acme.com"
	);
	expect(renderToStaticMarkup(<VerifiedBadge />)).toContain(">Verified<");
});

test("a catalog card's badge has the same colours", () => {
	const [first] = VERIFIED_TINT.split(" ");
	expect(renderToStaticMarkup(<EntryBadge variant="verified" />)).toContain(
		first ?? ""
	);
});
