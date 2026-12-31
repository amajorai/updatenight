import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HostNote, OpenToWorkNote } from "./profile-notes";

describe("the cards that need a public profile", () => {
	test("without one, both lead to making it", () => {
		const host = renderToStaticMarkup(<HostNote needsProfile />);
		expect(host).toContain('href="/portfolio"');
		expect(host).toContain("Set up a public profile");

		const work = renderToStaticMarkup(<OpenToWorkNote needsProfile />);
		expect(work).toContain('href="/portfolio"');
		expect(work).toContain("Create your public profile");
	});

	test("with one, they lead to the form and to editing the profile", () => {
		const host = renderToStaticMarkup(<HostNote needsProfile={false} />);
		expect(host).toContain('href="/events?host=true"');
		expect(host).toContain("Host a challenge");
		expect(host).not.toContain("public profile");

		const work = renderToStaticMarkup(<OpenToWorkNote needsProfile={false} />);
		expect(work).toContain('href="/portfolio?sheet=edit"');
		expect(work).toContain("Edit your profile");
		expect(work).not.toContain("public profile");
	});
});
