import { describe, expect, it } from "bun:test";
import { linkNames } from "@updatenight/types/agent-links";
import { answerNameLinks } from "./ai-name-links.ts";

const entry = (name: string, slug: string) => ({
	kind: "tool",
	name,
	path: `/tools/${slug}`,
	slug,
	tagline: "",
});

describe("the names an answer took from no lookup step", () => {
	it("sends along the entries and page items it names, and no others", () => {
		const text = "Vector Atlas and Mail Forge fit.";
		const links = answerNameLinks(
			[{ text: "" }, { text }],
			[entry("Vector Atlas", "vector-atlas"), entry("Unused", "unused")],
			{
				content: { items: [entry("Mail Forge", "mail-forge")] },
				page: "directory",
				path: "/directory",
			}
		);
		expect(links.map(({ name }) => name)).toEqual([
			"Vector Atlas",
			"Mail Forge",
		]);
		expect(linkNames(text, links)).toBe(
			"[Vector Atlas](/tools/vector-atlas) and [Mail Forge](/tools/mail-forge) fit."
		);
	});

	it("knows the page itself, and sends nothing without names", () => {
		const page = {
			content: { name: "Vector Atlas" },
			page: "entry",
			path: "/tools/vector-atlas",
		};
		expect(answerNameLinks([{ text: "Vector Atlas" }], [], page)).toMatchObject(
			[{ href: "/tools/vector-atlas" }]
		);
		expect(answerNameLinks([{ text: "Hello" }], [], null)).toEqual([]);
	});
});
