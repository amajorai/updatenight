import { describe, expect, test } from "bun:test";
import { buildEntriesUrl, createApiClient, resolveApiBase } from "./api.ts";

const ENTRY = {
	kind: "tool",
	slug: "pixel-editor",
	name: "Pixel Editor",
	tagline: "A tool for pixel art",
	categories: ["Design"],
	homepageUrl: "https://pixels.example",
	pricing: "free",
};

describe("catalog API client", () => {
	test("builds a filtered offset search URL", () => {
		const url = buildEntriesUrl("https://catalog.example", {
			filters: {
				query: "pixel art",
				kind: "tool",
				category: "design tools",
				pricing: "free",
			},
			limit: 10,
			pagination: { mode: "offset", offset: 20 },
		});
		expect(url.pathname).toBe("/api/entries");
		expect(url.searchParams.get("q")).toBe("pixel art");
		expect(url.searchParams.get("kind")).toBe("tool");
		expect(url.searchParams.get("category")).toBe("design tools");
		expect(url.searchParams.get("pricing")).toBe("free");
		expect(url.searchParams.get("limit")).toBe("10");
		expect(url.searchParams.get("offset")).toBe("20");
		expect(url.searchParams.has("page")).toBe(false);
	});

	test("decodes entries and preserves pagination metadata", async () => {
		const requestedUrls: URL[] = [];
		const client = createApiClient({
			baseUrl: "https://catalog.example",
			fetcher: async (input) => {
				requestedUrls.push(new URL(String(input)));
				return Response.json({
					items: [ENTRY],
					total: 41,
					page: 2,
					limit: 20,
					pages: 3,
				});
			},
		});
		const result = await client.listEntries({
			filters: { query: "pixel art", kind: "tool" },
			limit: 20,
			pagination: { mode: "page", page: 2 },
		});
		expect(result.items[0]?.slug).toBe("pixel-editor");
		expect(result.total).toBe(41);
		expect(requestedUrls[0]?.searchParams.get("page")).toBe("2");
	});

	test("loads an entry through an encoded detail route", async () => {
		const requestedUrls: URL[] = [];
		const client = createApiClient({
			baseUrl: "https://catalog.example",
			fetcher: async (input) => {
				requestedUrls.push(new URL(String(input)));
				return Response.json(ENTRY);
			},
		});
		const entry = await client.getEntry({ kind: "tool", slug: "pixel editor" });
		expect(requestedUrls[0]?.pathname).toBe("/api/entries/tool/pixel%20editor");
		expect(entry.name).toBe("Pixel Editor");
	});

	test("loads install files through the entry file route", async () => {
		const requestedUrls: URL[] = [];
		const client = createApiClient({
			baseUrl: "https://catalog.example",
			fetcher: async (input) => {
				requestedUrls.push(new URL(String(input)));
				return Response.json({
					files: [{ path: "src/components/button.tsx", content: "export {};" }],
					integrationPlan: "Install the peer dependencies first.",
				});
			},
		});
		const result = await client.getEntryFiles({
			kind: "component",
			slug: "shadcn-button",
		});

		expect(requestedUrls[0]?.pathname).toBe(
			"/api/entries/component/shadcn-button/files",
		);
		expect(result.files[0]?.path).toBe("src/components/button.tsx");
		expect(result.integrationPlan).toBe("Install the peer dependencies first.");
	});

	test("says why the API refused a request", async () => {
		const answers = [
			Response.json({ error: "No installable files" }, { status: 404 }),
			new Response("<html>Bad Gateway</html>", { status: 502 }),
		];
		const client = createApiClient({
			baseUrl: "https://catalog.example",
			fetcher: async () => answers.shift() ?? Response.error(),
		});
		const request = { kind: "tool", slug: "pixel-editor" } as const;

		await expect(client.getEntryFiles(request)).rejects.toThrow(
			/404.*\(No installable files\)$/,
		);
		await expect(client.getEntryFiles(request)).rejects.toThrow(/502\s*$/);
	});

	test("decodes semantic search entries and preserves server fields", async () => {
		const client = createApiClient({
			baseUrl: "https://catalog.example",
			fetcher: async (input, init) => {
				expect(new URL(String(input)).pathname).toBe("/api/search");
				expect(init?.method).toBe("POST");
				return Response.json({
					items: [
						{
							...ENTRY,
							_id: "entry-1",
							entryId: "entry-1",
							score: 0.91,
							status: "published",
						},
					],
					total: 1,
					query: "pixel art",
					blurred: false,
				});
			},
		});
		const result = await client.semanticSearch({
			query: "pixel art",
			limit: 20,
			token: "test-token",
		});
		expect(result.items[0]?.slug).toBe("pixel-editor");
		expect(result.items[0]?.homepageUrl).toBe("https://pixels.example");
		expect(result.items[0]?.score).toBe(0.91);
	});

	test("decodes the keyword answer of a server without an embedding key", async () => {
		const client = createApiClient({
			baseUrl: "https://catalog.example",
			fetcher: async () =>
				Response.json({
					items: [
						{
							...ENTRY,
							_id: "entry-1",
							entryId: "entry-1",
							score: 12.5,
							status: "published",
						},
					],
					total: 1,
					query: "pixel",
					mode: "keyword",
					blurred: false,
				}),
		});
		const result = await client.semanticSearch({
			query: "pixel",
			limit: 20,
			token: "test-token",
		});
		expect(result.items).toHaveLength(1);
		expect(result.items[0]?.slug).toBe("pixel-editor");
		expect(result.total).toBe(1);
		expect(result.mode).toBe("keyword");

		const empty = createApiClient({
			baseUrl: "https://catalog.example",
			fetcher: async () =>
				Response.json({
					items: [],
					total: 0,
					query: "the",
					mode: "keyword",
					blurred: false,
				}),
		});
		expect(
			(
				await empty.semanticSearch({
					query: "the",
					limit: 20,
					token: "test-token",
				})
			).items,
		).toEqual([]);
	});

	test("uses the documented API URL and secure default", () => {
		expect(
			resolveApiBase({ UPDATENIGHT_API_URL: "https://api.example/" }),
		).toBe("https://api.example");
		expect(resolveApiBase({})).toBe("https://api.updatenight.com");
		expect(
			resolveApiBase({ UPDATENIGHT_API_URL: "http://localhost:3000" }),
		).toBe("http://localhost:3000");
		expect(() =>
			resolveApiBase({ UPDATENIGHT_API_URL: "http://api.example" }),
		).toThrow("must use HTTPS outside localhost");
	});
});
