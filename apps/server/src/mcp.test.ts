import { describe, expect, it } from "bun:test";
import { CATALOG_CATEGORIES } from "@updatenight/types/taxonomy";
import {
	createMcpApplication,
	findSearchUiFile,
	MCP_MAX_REQUEST_BODY_BYTES,
	MCP_MAX_TOOL_INPUT_ELEMENTS,
} from "./mcp.ts";

const LINE_BREAK_PATTERN = /\r?\n/;

type McpHttpApp = ReturnType<typeof createMcpApplication>;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJsonRpcResponse(response: Response): Promise<unknown> {
	const body = await response.text();
	const dataLine = body
		.split(LINE_BREAK_PATTERN)
		.find((line) => line.startsWith("data: "));
	const json = dataLine ? dataLine.slice("data: ".length) : body;
	const value: unknown = JSON.parse(json);
	return value;
}

async function callTool(
	app: McpHttpApp,
	id: number,
	name: string,
	args: Record<string, unknown>
): Promise<unknown> {
	const response = await app.fetch(
		createRequest({
			jsonrpc: "2.0",
			id,
			method: "tools/call",
			params: { name, arguments: args },
		})
	);
	const payload = await readJsonRpcResponse(response);
	if (
		!(
			isRecord(payload) &&
			isRecord(payload.result) &&
			Array.isArray(payload.result.content) &&
			isRecord(payload.result.content[0]) &&
			typeof payload.result.content[0].text === "string"
		)
	) {
		throw new Error(`The ${name} tool returned an invalid response.`);
	}

	const value: unknown = JSON.parse(payload.result.content[0].text);
	return value;
}

function createRequest(
	body: unknown,
	{
		host = "mcp.example.test",
		origin = "agent.example.test",
		authorization,
	}: {
		host?: string;
		origin?: string;
		authorization?: string;
	} = {}
): Request {
	const headers = new Headers({
		Accept: "application/json, text/event-stream",
		"Content-Type": "application/json",
		Host: host,
		Origin: `https://${origin}`,
	});
	if (authorization) {
		headers.set("Authorization", authorization);
	}

	return new Request(`https://${host}/mcp`, {
		method: "POST",
		headers,
		body: JSON.stringify(body),
	});
}

describe("hosted MCP HTTP contract", () => {
	it("publishes only the public read-only tools", async () => {
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: async () => Response.json({ items: [], total: 0 }),
		});
		const response = await app.fetch(
			createRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" })
		);
		const payload = await readJsonRpcResponse(response);

		expect(response.status).toBe(200);
		expect(isRecord(payload)).toBe(true);
		if (!(isRecord(payload) && isRecord(payload.result))) {
			throw new Error("The MCP tools/list response is malformed.");
		}

		const tools = payload.result.tools;
		expect(Array.isArray(tools)).toBe(true);
		if (!Array.isArray(tools)) {
			throw new Error("The MCP tools/list response omitted its tools.");
		}

		expect(tools.map((tool) => (isRecord(tool) ? tool.name : null))).toEqual([
			"search",
			"get_entry",
			"get_entry_files",
			"list_categories",
			"list_news",
		]);
		const searchTool = tools.find(
			(tool) => isRecord(tool) && tool.name === "search"
		);
		expect(
			isRecord(searchTool) &&
				isRecord(searchTool._meta) &&
				isRecord(searchTool._meta.ui)
				? searchTool._meta.ui.resourceUri
				: undefined
		).toBe("ui://updatenight/search");
		expect(
			tools.every(
				(tool) =>
					isRecord(tool) &&
					isRecord(tool.annotations) &&
					tool.annotations.readOnlyHint === true &&
					tool.annotations.destructiveHint === false
			)
		).toBe(true);
	});

	it("serves the selectable MCP App search resource", async () => {
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: async () => Response.json({ items: [], total: 0 }),
		});
		const response = await app.fetch(
			createRequest({
				jsonrpc: "2.0",
				id: 8,
				method: "resources/read",
				params: { uri: "ui://updatenight/search" },
			})
		);
		const payload = await readJsonRpcResponse(response);

		expect(response.status).toBe(200);
		expect(isRecord(payload) && isRecord(payload.result)).toBe(true);
		if (!(isRecord(payload) && isRecord(payload.result))) {
			throw new Error("The MCP resource read response is malformed.");
		}
		const contents = payload.result.contents;
		expect(Array.isArray(contents)).toBe(true);
		if (!(Array.isArray(contents) && isRecord(contents[0]))) {
			throw new Error("The MCP search resource returned no HTML.");
		}
		expect(contents[0].mimeType).toBe("text/html;profile=mcp-app");
		expect(contents[0].text).toContain("Waiting for search results");
	});

	it("returns search cards in the format used by the selectable UI", async () => {
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: async () =>
				Response.json({
					items: [
						{
							_id: "entry-123",
							kind: "component",
							name: "Button",
							pricing: "open-source",
							slug: "shadcn-button",
							tagline: "A reusable button.",
							componentLibrarySlug: "shadcn-ui",
							componentSlug: "button",
						},
					],
					total: 1,
				}),
		});
		const result = await callTool(app, 9, "search", { q: "button" });

		expect(result).toMatchObject({
			blurred: false,
			query: "button",
			items: [
				{
					entryId: "entry-123",
					kind: "component",
					name: "Button",
					score: 0,
					slug: "shadcn-button",
				},
			],
		});
	});

	it("uses the public entries API and drops inbound credentials", async () => {
		let seenRequest: Request | undefined;
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: (request) => {
				seenRequest = request;
				return Promise.resolve(
					Response.json({
						items: [{ index: 201 }, { index: 202 }, { index: 203 }],
						total: 250,
					})
				);
			},
		});
		const response = await app.fetch(
			createRequest(
				{
					jsonrpc: "2.0",
					id: 2,
					method: "tools/call",
					params: {
						name: "search",
						arguments: {
							q: "button",
							kind: "component",
							category: "ui",
							pricing: "free",
							componentLibrarySlug: "shadcn-ui",
							limit: 3,
							offset: 201,
						},
					},
				},
				{ authorization: "Bearer caller-token" }
			)
		);
		const payload = await readJsonRpcResponse(response);

		expect(response.status).toBe(200);
		expect(seenRequest?.url).toBe(
			"http://updatenight.internal/entries?limit=3&offset=201&q=button&kind=component&category=ui&pricing=free&componentLibrarySlug=shadcn-ui"
		);
		expect(seenRequest?.headers.has("authorization")).toBe(false);
		expect(seenRequest?.headers.has("cookie")).toBe(false);
		expect(isRecord(payload)).toBe(true);
		if (!(isRecord(payload) && isRecord(payload.result))) {
			throw new Error("The MCP tools/call response is malformed.");
		}

		const content = payload.result.content;
		expect(Array.isArray(content)).toBe(true);
		if (!(Array.isArray(content) && isRecord(content[0]))) {
			throw new Error("The MCP tool returned no content.");
		}

		const resultText = content[0].text;
		expect(typeof resultText).toBe("string");
		if (typeof resultText !== "string") {
			throw new Error("The MCP search result was not text.");
		}

		const result: unknown = JSON.parse(resultText);
		expect(isRecord(result)).toBe(true);
		if (!isRecord(result)) {
			throw new Error("The MCP search result is malformed.");
		}

		expect(result).toMatchObject({
			total: 250,
			offset: 201,
			limit: 3,
			nextOffset: 204,
		});
		expect(result.items).toEqual([
			{ index: 201 },
			{ index: 202 },
			{ index: 203 },
		]);
	});

	it("serves public entry details, categories, and paged news", async () => {
		const requests: string[] = [];
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: (request) => {
				const url = new URL(request.url);
				requests.push(`${url.pathname}${url.search}`);
				if (url.pathname === "/entries/skill/example-skill") {
					return Response.json({ kind: "skill", slug: "example-skill" });
				}
				if (url.pathname === "/entries/component/shadcn-button/files") {
					return Response.json({
						files: [{ path: "src/button.tsx", content: "export {}" }],
						integrationPlan: "Install dependencies first.",
					});
				}
				if (url.pathname === "/news") {
					return Response.json({
						items: [
							{ title: "First" },
							{ title: "Second" },
							{ title: "Third" },
						],
						total: 3,
					});
				}
				return Response.json({ items: [], total: 0 });
			},
		});

		const entry = await callTool(app, 4, "get_entry", {
			kind: "skill",
			slug: "example-skill",
		});
		const files = await callTool(app, 5, "get_entry_files", {
			kind: "component",
			slug: "shadcn-button",
		});
		const categories = await callTool(app, 6, "list_categories", {});
		const news = await callTool(app, 7, "list_news", {
			days: 30,
			limit: 2,
			offset: 1,
		});

		expect(entry).toEqual({ kind: "skill", slug: "example-skill" });
		expect(files).toEqual({
			files: [{ path: "src/button.tsx", content: "export {}" }],
			integrationPlan: "Install dependencies first.",
		});
		expect(categories).toMatchObject({
			categories: CATALOG_CATEGORIES.map(({ slug }) => slug),
		});
		expect(news).toMatchObject({
			items: [{ title: "Second" }, { title: "Third" }],
			total: 3,
			offset: 1,
			limit: 2,
			nextOffset: null,
		});
		expect(requests).toEqual([
			"/entries/skill/example-skill",
			"/entries/component/shadcn-button/files",
			"/news?page=1&limit=200&days=30",
		]);
	});

	it("rejects a request body over the size limit before parsing it", async () => {
		let apiCalls = 0;
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: () => {
				apiCalls += 1;
				return Response.json({ items: [], total: 0 });
			},
		});
		const padding = "a".repeat(MCP_MAX_REQUEST_BODY_BYTES + 1024);
		const jsonResponse = await app.fetch(
			createRequest({
				jsonrpc: "2.0",
				id: 10,
				method: "tools/call",
				params: { name: "search", arguments: { q: padding } },
			})
		);
		expect(jsonResponse.status).toBe(413);

		// The same body streamed without a Content-Length header.
		const chunks = [
			'{"jsonrpc":"2.0","id":11,"method":"tools/list","params":{"pad":"',
			padding,
			'"}}',
		];
		const streamedResponse = await app.fetch(
			new Request("https://mcp.example.test/mcp", {
				method: "POST",
				headers: {
					Accept: "application/json, text/event-stream",
					"Content-Type": "application/json",
					Host: "mcp.example.test",
					Origin: "https://agent.example.test",
				},
				body: new ReadableStream({
					start(controller) {
						const encoder = new TextEncoder();
						for (const chunk of chunks) {
							controller.enqueue(encoder.encode(chunk));
						}
						controller.close();
					},
				}),
			})
		);
		expect(streamedResponse.status).toBe(413);
		expect(apiCalls).toBe(0);
	});

	it("rejects tool arguments with too many elements", async () => {
		let apiCalls = 0;
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: () => {
				apiCalls += 1;
				return Response.json({ items: [], total: 0 });
			},
		});
		const args: Record<string, unknown> = { q: "button" };
		for (let index = 0; index < MCP_MAX_TOOL_INPUT_ELEMENTS + 1; index += 1) {
			args[`extra${index}`] = index;
		}
		const response = await app.fetch(
			createRequest({
				jsonrpc: "2.0",
				id: 12,
				method: "tools/call",
				params: { name: "search", arguments: args },
			})
		);
		const payload = await readJsonRpcResponse(response);
		const rejected =
			isRecord(payload) &&
			(isRecord(payload.error) ||
				(isRecord(payload.result) && payload.result.isError === true));
		expect(rejected).toBe(true);
		expect(apiCalls).toBe(0);
	});

	it("rejects unlisted host and origin values before MCP dispatch", async () => {
		const app = createMcpApplication({
			allowedHosts: ["mcp.example.test"],
			allowedOrigins: ["agent.example.test"],
			requestApi: async () => Response.json({ items: [], total: 0 }),
		});
		const requestBody = { jsonrpc: "2.0", id: 3, method: "tools/list" };

		const badHostResponse = await app.fetch(
			createRequest(requestBody, { host: "attacker.example.test" })
		);
		const badOriginResponse = await app.fetch(
			createRequest(requestBody, { origin: "attacker.example.test" })
		);

		expect(badHostResponse.status).toBe(403);
		expect(badOriginResponse.status).toBe(403);
	});
});

describe("MCP search page location", () => {
	const imageFiles = new Set(["/app/apps/mcp/src/ui/search.html"]);
	const repoFiles = new Set(["/repo/apps/mcp/src/ui/search.html"]);

	it("finds the page from the source file and from a local build", () => {
		for (const moduleUrl of [
			"file:///repo/apps/server/src/mcp.ts",
			"file:///repo/apps/server/dist/index.mjs",
		]) {
			const found = findSearchUiFile(moduleUrl, (file) =>
				repoFiles.has(file.pathname)
			);
			expect(found.pathname).toBe("/repo/apps/mcp/src/ui/search.html");
		}
	});

	it("finds the page from the bundle of the server image", () => {
		const found = findSearchUiFile("file:///app/dist/index.mjs", (file) =>
			imageFiles.has(file.pathname)
		);
		expect(found.pathname).toBe("/app/apps/mcp/src/ui/search.html");
	});

	it("names the places it looked in when the page is missing", () => {
		expect(() =>
			findSearchUiFile("file:///app/dist/index.mjs", () => false)
		).toThrow("/app/apps/mcp/src/ui/search.html");
	});
});
