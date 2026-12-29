import { describe, expect, it } from "bun:test";
import type { UIMessage } from "ai";
import {
	agentPagePath,
	agentPageTitle,
	pageContextOf,
	pageContextParts,
	quoteText,
} from "./page-context";

const page = { path: "/tools/bun", title: "Bun" };

describe("the page the chat is told about", () => {
	it("keeps a list's filters and leaves every other parameter out", () => {
		expect(
			agentPagePath(
				"/directory",
				new URLSearchParams("q=vector db&token=secret&type=tools&ref=mail")
			)
		).toBe("/directory?type=tools&q=vector+db");
		expect(
			agentPagePath("/news", new URLSearchParams("page=2&origin=curated"))
		).toBe("/news?origin=curated&page=2");
		expect(
			agentPagePath(
				"/directory",
				new URLSearchParams("type=components&view=all")
			)
		).toBe("/directory?type=components&view=all");
		expect(agentPagePath("/tools/bun", null)).toBe("/tools/bun");
	});

	it("drops a query it cannot send, and an address it cannot send", () => {
		expect(
			agentPagePath("/search", new URLSearchParams({ q: "x".repeat(600) }))
		).toBe("/search");
		expect(
			agentPagePath("/search", new URLSearchParams({ q: 'it\'s "x"' }))
		).toBe("/search?q=it%27s+%22x%22");
		expect(agentPagePath("//evil.example", null)).toBeNull();
		expect(agentPagePath(`/${"a".repeat(600)}`, null)).toBeNull();
	});

	it("names the page by its own title", () => {
		expect(agentPageTitle("Bun | Update Night", "/tools/bun")).toBe("Bun");
		expect(agentPageTitle("Update Night", "/")).toBe("Home");
		expect(agentPageTitle(" ", "/tools/bun")).toBe("/tools/bun");
		expect(agentPageTitle("x".repeat(400), "/a")).toHaveLength(160);
	});

	it("puts a selection on one line and caps it", () => {
		expect(quoteText("  Runs\n\n fast ")).toBe("Runs fast");
		expect(quoteText("x".repeat(4000))).toHaveLength(1500);
	});

	it("sends the page, the quote, both or nothing", () => {
		expect(pageContextParts({ page, quote: null, shared: true })).toEqual([
			{ type: "data-page-context", data: page },
		]);
		expect(pageContextParts({ page, quote: "Fast", shared: false })).toEqual([
			{
				type: "data-page-context",
				data: { ...page, quote: "Fast", shared: false },
			},
		]);
		expect(pageContextParts({ page, quote: null, shared: false })).toEqual([]);
		expect(pageContextParts({ page: null, quote: "x", shared: true })).toEqual(
			[]
		);
	});

	it("reads the page back from a saved message, and none from an old one", () => {
		const message = (...parts: unknown[]) =>
			({ id: "u", role: "user", parts }) as unknown as UIMessage;
		const text = { type: "text", text: "What is this?" };
		expect(
			pageContextOf(message({ type: "data-page-context", data: page }, text))
		).toEqual(page);
		expect(pageContextOf(message(text))).toBeNull();
		expect(
			pageContextOf(
				message(
					{
						type: "data-page-context",
						data: { path: "javascript:alert(1)", title: "x" },
					},
					text
				)
			)
		).toBeNull();
	});
});
