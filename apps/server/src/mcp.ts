import { existsSync, readFileSync } from "node:fs";
import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import {
	CATALOG_CATEGORIES,
	normalizeCategory,
} from "@updatenight/types/taxonomy";
import type { Context } from "hono";
import { z } from "zod/v4";

const API_PAGE_SIZE = 200;
const CATEGORY_SLUGS = CATALOG_CATEGORIES.map(({ slug }) => slug);
const DEFAULT_LIMIT = 24;
const DEFAULT_NEWS_DAYS = 7;
const MAX_OFFSET = 100_000;
const INTERNAL_API_ORIGIN = "http://updatenight.internal";
const SEARCH_UI_URI = "ui://updatenight/search";
const SEARCH_UI_MIME_TYPE = "text/html;profile=mcp-app";
// Limits for an endpoint anyone can POST to (GHSA-f897-62hf-6gxq and
// GHSA-46jr-4wx8-v453). A JSON body over the bound is answered 413 by the Hono
// body parser before it is parsed, and the MCP handler holds the same bound for
// any body it reads itself. Every tool here takes a handful of short fields, so
// both limits leave ample room.
export const MCP_MAX_REQUEST_BODY_BYTES = 64 * 1024;
export const MCP_MAX_TOOL_INPUT_ELEMENTS = 100;
// Requests one address may send to the hosted endpoint per minute. A session
// of an agent opens with a few calls (initialize, the tool list) and then one
// per tool use, so this leaves room for a busy agent and stops a flood.
export const MCP_REQUESTS_PER_MINUTE = 120;
// The page is apps/mcp/src/ui/search.html. The source file and a local build sit
// two folders below the apps folder (apps/server/src, apps/server/dist). In the
// server image the bundle is /app/dist/index.mjs, next to the apps folder.
const SEARCH_UI_LOCATIONS = [
	"../../mcp/src/ui/search.html",
	"../apps/mcp/src/ui/search.html",
] as const;

export function findSearchUiFile(
	moduleUrl: string,
	fileExists: (file: URL) => boolean = existsSync
): URL {
	const candidates = SEARCH_UI_LOCATIONS.map(
		(location) => new URL(location, moduleUrl)
	);
	const found = candidates.find((candidate) => fileExists(candidate));
	if (!found) {
		throw new Error(
			`MCP search page not found, looked in ${candidates
				.map((candidate) => candidate.pathname)
				.join(" and ")}`
		);
	}
	return found;
}

const SEARCH_UI_HTML = readFileSync(findSearchUiFile(import.meta.url), "utf8");
const SAFE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const READ_ONLY_TOOL_ANNOTATIONS = {
	destructiveHint: false,
	idempotentHint: true,
	readOnlyHint: true,
} as const;

const PRICING_TIERS = [
	"free",
	"freemium",
	"paid",
	"open-source",
	"unknown",
] as const;

export type PublicApiRequest = (
	request: Request
) => Response | Promise<Response>;

export interface McpApplicationOptions {
	allowedHosts: string[];
	allowedOrigins: string[];
	requestApi: PublicApiRequest;
}

// The API answers 404 for an entry that is not there and for one without files;
// only the `error` text tells them apart.
const NO_FILES_ERROR = "No installable files";

class PublicApiError extends Error {
	readonly reason: unknown;
	readonly status: number;

	constructor(status: number, reason: unknown) {
		super(`Public API returned ${status}`);
		this.status = status;
		this.reason = reason;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPage(value: unknown): { items: unknown[]; total: number } {
	if (!isRecord(value)) {
		throw new Error("The public API returned an invalid page.");
	}

	const { items, total } = value;
	if (!Array.isArray(items) || typeof total !== "number") {
		throw new Error("The public API returned an invalid page.");
	}

	return { items, total };
}

function apiRequest(path: string): Request {
	return new Request(new URL(path, INTERNAL_API_ORIGIN), {
		headers: { Accept: "application/json" },
	});
}

async function readApiJson(
	requestApi: PublicApiRequest,
	path: string
): Promise<unknown> {
	const response = await requestApi(apiRequest(path));
	if (!response.ok) {
		const body: unknown = await response.json().catch(() => null);
		throw new PublicApiError(
			response.status,
			isRecord(body) ? body.error : undefined
		);
	}

	const value: unknown = await response.json();
	return value;
}

function jsonResult(value: unknown) {
	return {
		content: [
			{
				type: "text" as const,
				text: JSON.stringify(value, null, 2) ?? "null",
			},
		],
	};
}

function errorMessage(error: unknown): string {
	if (!(error instanceof PublicApiError && error.status === 404)) {
		return "The public catalog API could not complete this request.";
	}
	return error.reason === NO_FILES_ERROR
		? "This catalog entry has no installable files."
		: "No published catalog entry was found.";
}

function errorResult(error: unknown) {
	return {
		content: [{ type: "text" as const, text: errorMessage(error) }],
		isError: true,
	};
}

async function runTool<T>(operation: () => Promise<T>) {
	try {
		return jsonResult(await operation());
	} catch (error) {
		return errorResult(error);
	}
}

function paginatedApiParams(offset: number): URLSearchParams {
	const page = Math.floor(offset / API_PAGE_SIZE) + 1;
	return new URLSearchParams({
		page: String(page),
		limit: String(API_PAGE_SIZE),
	});
}

function pageResult(
	items: unknown[],
	total: number,
	offset: number,
	limit: number
) {
	const nextOffset = offset + items.length;
	return {
		total,
		offset,
		limit,
		items,
		nextOffset: nextOffset < total ? nextOffset : null,
	};
}

function paginateNews(value: unknown, offset: number, limit: number) {
	const page = readPage(value);
	const skip = offset % API_PAGE_SIZE;
	const items = page.items.slice(skip, skip + limit);
	return pageResult(items, page.total, offset, limit);
}

function searchAppItem(value: unknown): unknown {
	if (!isRecord(value)) {
		return value;
	}
	let entryId: string | undefined;
	if (typeof value.entryId === "string") {
		entryId = value.entryId;
	} else if (typeof value._id === "string") {
		entryId = value._id;
	}
	if (!entryId) {
		return value;
	}
	return {
		componentLibrarySlug: value.componentLibrarySlug,
		componentSlug: value.componentSlug,
		entryId,
		kind: value.kind,
		name: value.name,
		pricing: value.pricing ?? null,
		score: typeof value.score === "number" ? value.score : 0,
		slug: value.slug,
		tagline: value.tagline,
	};
}

function createEntrySearchPath(options: {
	limit: string;
	offset: string;
	q?: string;
	kind?: string;
	category?: string;
	pricing?: string;
	componentLibrarySlug?: string;
}): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(options)) {
		if (typeof value === "string") {
			params.set(key, value);
		}
	}
	return `/entries?${params}`;
}

export function createMcpApplication({
	allowedHosts,
	allowedOrigins,
	requestApi,
}: McpApplicationOptions) {
	const createServer = (): McpServer => {
		const server = new McpServer(
			{ name: "updatenight", version: "1.0.0" },
			{ maxToolInputElements: MCP_MAX_TOOL_INPUT_ELEMENTS }
		);
		server.registerResource(
			"search_ui",
			SEARCH_UI_URI,
			{
				description:
					"Interactive catalog search cards with user selection controls.",
				mimeType: SEARCH_UI_MIME_TYPE,
				title: "Update Night Search",
			},
			async (uri) => ({
				contents: [
					{
						mimeType: SEARCH_UI_MIME_TYPE,
						text: SEARCH_UI_HTML,
						uri: uri.href,
					},
				],
			})
		);

		server.registerTool(
			"search",
			{
				description:
					"Search published Update Night catalog entries with optional kind, category, pricing, and component library filters.",
				annotations: READ_ONLY_TOOL_ANNOTATIONS,
				_meta: { ui: { resourceUri: SEARCH_UI_URI } },
				inputSchema: z.object({
					q: z.string().max(500).optional(),
					kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
					// The API reads the slug, the name and the older words for it.
					category: z
						.string()
						.max(100)
						.refine((value) => normalizeCategory(value) !== null, {
							error: "Unknown category. list_categories names them all.",
						})
						.describe(`One of: ${CATEGORY_SLUGS.join(", ")}`)
						.optional(),
					pricing: z.enum(PRICING_TIERS).optional(),
					componentLibrarySlug: z
						.string()
						.max(100)
						.regex(SAFE_SLUG_PATTERN)
						.optional(),
					limit: z.int().min(1).max(API_PAGE_SIZE).default(DEFAULT_LIMIT),
					offset: z.int().min(0).max(MAX_OFFSET).default(0),
				}),
			},
			async ({
				q,
				kind,
				category,
				pricing,
				componentLibrarySlug,
				limit,
				offset,
			}) =>
				runTool(async () => {
					const value = await readApiJson(
						requestApi,
						createEntrySearchPath({
							limit: String(limit),
							offset: String(offset),
							q,
							kind,
							category,
							pricing,
							componentLibrarySlug,
						})
					);
					const page = readPage(value);
					return {
						...pageResult(
							page.items.map(searchAppItem),
							page.total,
							offset,
							limit
						),
						blurred: false,
						query: q ?? "",
					};
				})
		);

		server.registerTool(
			"get_entry",
			{
				description:
					"Get the full public details for a published catalog entry by kind and slug.",
				annotations: READ_ONLY_TOOL_ANNOTATIONS,
				inputSchema: z.object({
					kind: z.enum(CATALOG_ENTRY_KINDS),
					slug: z.string().max(100).regex(SAFE_SLUG_PATTERN),
				}),
			},
			async ({ kind, slug }) =>
				runTool(() =>
					readApiJson(
						requestApi,
						`/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}`
					)
				)
		);

		server.registerTool(
			"get_entry_files",
			{
				description:
					"Get the installable source files and integration plan for a published catalog entry.",
				annotations: READ_ONLY_TOOL_ANNOTATIONS,
				inputSchema: z.object({
					kind: z.enum(CATALOG_ENTRY_KINDS),
					slug: z.string().max(100).regex(SAFE_SLUG_PATTERN),
				}),
			},
			async ({ kind, slug }) =>
				runTool(() =>
					readApiJson(
						requestApi,
						`/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}/files`
					)
				)
		);

		server.registerTool(
			"list_categories",
			{
				description:
					"List the public categories used by the Update Night catalog.",
				annotations: READ_ONLY_TOOL_ANNOTATIONS,
				inputSchema: z.object({}),
			},
			async () => jsonResult({ categories: CATEGORY_SLUGS })
		);

		server.registerTool(
			"list_news",
			{
				description:
					"List recent published Update Night news items, newest first.",
				annotations: READ_ONLY_TOOL_ANNOTATIONS,
				inputSchema: z.object({
					days: z.int().min(1).max(365).default(DEFAULT_NEWS_DAYS),
					limit: z.int().min(1).max(API_PAGE_SIZE).default(DEFAULT_LIMIT),
					offset: z.int().min(0).max(MAX_OFFSET).default(0),
				}),
			},
			async ({ days, limit, offset }) =>
				runTool(async () => {
					const params = paginatedApiParams(offset);
					params.set("days", String(days));
					const value = await readApiJson(requestApi, `/news?${params}`);
					return paginateNews(value, offset, limit);
				})
		);

		return server;
	};

	const handler = createMcpHandler(createServer, {
		maxRequestBodySize: MCP_MAX_REQUEST_BODY_BYTES,
	});

	const app = createMcpHonoApp({
		host: "0.0.0.0",
		allowedHosts,
		allowedOrigins,
		maxRequestBodySize: MCP_MAX_REQUEST_BODY_BYTES,
	});

	const bridgeRequest = (context: Context) =>
		handler.fetch(context.req.raw, { parsedBody: context.get("parsedBody") });

	app.all("/mcp", bridgeRequest);
	app.all("/mcp/", bridgeRequest);

	return app;
}
