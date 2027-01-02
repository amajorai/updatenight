import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { NAME_REDIRECTS } from "./name-redirects";
import { PLACE_NAMES } from "./names";
import { STACK_REDIRECTS } from "./stack-redirects";

const APP = path.join(import.meta.dir, "../../app");

// Route groups such as (home) and (auth) add nothing to the address. A list
// with a loading page of its own sits in a group (list) in its folder.
const GROUPS = readdirSync(APP).filter(
	(name) => name.startsWith("(") && name.endsWith(")")
);

/** Whether an address is served by a page of the app. */
function hasPage(address: string): boolean {
	const parts = address.split("/").filter(Boolean);
	return ["", ...GROUPS].some((group) =>
		["", "(list)"].some((list) =>
			existsSync(path.join(APP, group, ...parts, list, "page.tsx"))
		)
	);
}

const destinationOf = (source: string) =>
	NAME_REDIRECTS.find((redirect) => redirect.source === source)?.destination;

describe("NAME_REDIRECTS", () => {
	test("a list a page sits under goes to that list", () => {
		expect(destinationOf("/people")).toBe("/talent");
		expect(destinationOf("/posts")).toBe("/");
		expect(destinationOf("/articles")).toBe("/");
		expect(destinationOf("/org")).toBe("/settings/organizations");
		expect(destinationOf("/settings")).toBe("/account");
	});

	test("the name of a place leads to it", () => {
		expect(PLACE_NAMES["/events"]).toBe("Challenges");
		expect(destinationOf("/challenges")).toBe("/events");
		expect(PLACE_NAMES["/library"]).toBe("Saved");
		expect(destinationOf("/saved")).toBe("/library");
		expect(destinationOf("/careers")).toBe("/jobs");
		expect(destinationOf("/sign-in")).toBe("/login");
		expect(destinationOf("/sign-up")).toBe("/signup");
	});

	test("the old dashboard leads home, where sign in lands", () => {
		expect(destinationOf("/dashboard")).toBe("/");
		expect(hasPage("/dashboard")).toBe(false);
	});

	test("every destination is a page and no source is one", () => {
		for (const redirect of NAME_REDIRECTS) {
			expect(hasPage(redirect.destination)).toBe(true);
			expect(hasPage(redirect.source)).toBe(false);
		}
	});

	test("every redirect is permanent and listed once", () => {
		const sources = [...NAME_REDIRECTS, ...STACK_REDIRECTS].map(
			(redirect) => redirect.source
		);
		expect(new Set(sources).size).toBe(sources.length);
		for (const redirect of NAME_REDIRECTS) {
			expect(redirect.permanent).toBe(true);
			expect(redirect.destination).not.toBe(redirect.source);
		}
	});

	test("the pages under a list are left alone", () => {
		for (const redirect of NAME_REDIRECTS) {
			expect(redirect.source.split("/").length).toBe(2);
		}
		expect(hasPage("/people/[handle]")).toBe(true);
		expect(hasPage("/posts/[id]")).toBe(true);
		expect(hasPage("/org/[slug]")).toBe(true);
	});
});
