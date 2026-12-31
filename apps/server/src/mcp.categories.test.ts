import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { CATALOG_CATEGORIES } from "@updatenight/types/taxonomy";
import { createMcpApplication } from "./mcp.ts";

const RUST_CATEGORIES = /\nconst CATEGORIES: &\[&str\] = &\[([^\]]*)\];/;
const QUOTED = /"([^"]+)"/g;

function searchRequest(category: string): Request {
	return new Request("https://mcp.example.test/mcp", {
		method: "POST",
		headers: {
			Accept: "application/json, text/event-stream",
			"Content-Type": "application/json",
			Host: "mcp.example.test",
			Origin: "https://agent.example.test",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "search", arguments: { category } },
		}),
	});
}

describe("the categories of the MCP servers", () => {
	it("search takes a slug, a name or an old slug and refuses any other", async () => {
		const asked: string[] = [];
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: (request) => {
				asked.push(new URL(request.url).searchParams.get("category") ?? "");
				return Promise.resolve(Response.json({ items: [], total: 0 }));
			},
		});
		const known = ["developer-tools", "Developer Tools", "cli"];
		for (const category of known) {
			await (await app.fetch(searchRequest(category))).text();
		}
		const refused = await (await app.fetch(searchRequest("novelty"))).text();

		expect(refused).toContain("Unknown category");
		expect(asked).toEqual(known);
	});

	it("the local server lists the same ones", () => {
		const source = readFileSync(
			new URL("../../mcp/src/tools.rs", import.meta.url),
			"utf8"
		).replaceAll("\r\n", "\n");
		const list = RUST_CATEGORIES.exec(source)?.[1] ?? "";

		expect([...list.matchAll(QUOTED)].map(([, slug]) => slug)).toEqual(
			CATALOG_CATEGORIES.map(({ slug }) => slug)
		);
	});
});
