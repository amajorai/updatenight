import { describe, expect, test } from "bun:test";
import { SITE_URL } from "../site";
import {
	directoryListJsonLd,
	newsListJsonLd,
	publishersListJsonLd,
} from "./page-lists";

describe("ItemList of the entries a page shows", () => {
	test("one type of the directory", () => {
		const data = directoryListJsonLd("tools", [
			{ kind: "tool", name: "A", slug: "a" },
		]);
		expect(data).toMatchObject({
			itemListElement: [{ name: "A", url: `${SITE_URL}/tools/a` }],
			numberOfItems: 1,
			url: `${SITE_URL}/directory?type=tools`,
		});
	});

	test("the agents link their own pages", () => {
		const data = directoryListJsonLd("agents", [
			{ kind: "tool", name: "Codex CLI", slug: "codex-cli" },
		]);
		expect(data).toMatchObject({
			itemListElement: [{ url: `${SITE_URL}/agents/codex-cli` }],
			url: `${SITE_URL}/directory?type=agents`,
		});
	});

	test("the whole directory links each entry by its kind", () => {
		const data = directoryListJsonLd("all", [
			{ kind: "mcp", name: "M", slug: "m" },
			{ kind: "component-library", name: "L", slug: "l" },
			{ kind: "component", name: "Button", slug: "button" },
		]);
		expect(data?.url).toBe(`${SITE_URL}/directory`);
		expect(data?.itemListElement.map((item) => item.url)).toEqual([
			`${SITE_URL}/mcp/m`,
			`${SITE_URL}/libraries/l`,
		]);
	});

	test("news stories link their own pages here", () => {
		const data = newsListJsonLd([{ _id: "s1", title: "A story" }]);
		expect(data).toMatchObject({
			itemListElement: [{ name: "A story", url: `${SITE_URL}/news/s1` }],
			url: `${SITE_URL}/news`,
		});
	});

	test("publishers link their pages, 24 at most", () => {
		const data = publishersListJsonLd(
			Array.from({ length: 30 }, (_, i) => ({ name: `P${i}`, slug: `p-${i}` }))
		);
		expect(data?.itemListElement).toHaveLength(24);
		expect(data?.itemListElement[0]?.url).toBe(`${SITE_URL}/publishers/p-0`);
	});

	test("an empty list has none", () => {
		expect(directoryListJsonLd("tools", [])).toBeNull();
		expect(directoryListJsonLd("all", [])).toBeNull();
		expect(newsListJsonLd([])).toBeNull();
		expect(publishersListJsonLd([])).toBeNull();
	});
});
