import { describe, expect, it } from "bun:test";
import {
	advisoryMatchUrls,
	entriesByKey,
	entriesOf,
	repositoryUrl,
} from "./match.ts";

const acme = {
	dedupeKeys: ["url:tool:https://github.com/acme/editor"],
	kind: "tool",
	name: "Acme Editor",
	slug: "acme-editor",
};

describe("the addresses of an advisory", () => {
	it("are its repository and its package pages", () => {
		expect(
			advisoryMatchUrls({
				packages: [
					{ ecosystem: "npm", name: "@acme/editor" },
					{ ecosystem: "pip", name: "acme" },
					{ ecosystem: "maven", name: "com.acme:editor" },
				],
				sourceRepo: "https://github.com/Acme/Editor.git",
			})
		).toEqual([
			"https://github.com/acme/editor",
			"https://npmjs.com/package/@acme/editor",
			"https://pypi.org/project/acme",
		]);
	});

	it("leave out a page that is not a whole repository", () => {
		expect(repositoryUrl("https://github.com/acme")).toBeNull();
		expect(
			repositoryUrl("https://github.com/acme/editor/tree/main/packages/a")
		).toBeNull();
		expect(repositoryUrl("https://gitlab.com/acme/editor")).toBeNull();
		expect(repositoryUrl(null)).toBeNull();
	});
});

describe("the entries of an advisory", () => {
	const byKey = entriesByKey([acme]);

	it("are those with the same address, once each", () => {
		const url = "https://github.com/acme/editor";
		expect(entriesOf([url, url], byKey)).toEqual([
			{ kind: "tool", name: "Acme Editor", slug: "acme-editor" },
		]);
	});

	it("are never found by a similar name", () => {
		expect(
			entriesOf(
				[
					"https://github.com/acme/editor-plugin",
					"https://github.com/other/editor",
					"https://npmjs.com/package/acme-editor",
				],
				byKey
			)
		).toEqual([]);
	});
});
