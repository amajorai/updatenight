import { describe, expect, it } from "bun:test";
import { createMcpApplication } from "./mcp.ts";

/** What `get_entry_files` says when the API answers 404 with this error. */
async function filesAnswer(error: string): Promise<string> {
	const app = createMcpApplication({
		allowedHosts: ["mcp.example.test"],
		allowedOrigins: ["agent.example.test"],
		requestApi: () => Response.json({ error }, { status: 404 }),
	});
	const response = await app.fetch(
		new Request("https://mcp.example.test/mcp", {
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
				params: {
					name: "get_entry_files",
					arguments: { kind: "tool", slug: "example-tool" },
				},
			}),
		})
	);
	return await response.text();
}

describe("the files tool of the hosted MCP server", () => {
	it("says that an entry has no files when the entry is there", async () => {
		const answer = await filesAnswer("No installable files");

		expect(answer).toContain("This catalog entry has no installable files.");
		expect(answer).not.toContain("No published catalog entry was found.");
	});

	it("says that no entry was found when there is none", async () => {
		const answer = await filesAnswer("Not found");

		expect(answer).toContain("No published catalog entry was found.");
	});
});
