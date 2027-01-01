import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
} from "@updatenight/types/entry";
import { z } from "zod";
import { terminalText } from "./security.ts";

const DEFAULT_API_URL = "https://api.updatenight.com";
const REQUEST_TIMEOUT_MS = 15_000;

const entrySchema = z
	.object({
		kind: z.enum(CATALOG_ENTRY_KINDS),
		slug: z.string(),
		name: z.string(),
		tagline: z.string(),
		pricing: z.string().nullish(),
		categories: z.array(z.string()).default([]),
		homepageUrl: z.string().default(""),
		installSnippet: z.string().nullish(),
		description: z.string().nullish(),
		repoUrl: z.string().nullish(),
		docsUrl: z.string().nullish(),
		componentLibrarySlug: z.string().nullish(),
		componentSlug: z.string().nullish(),
		componentCount: z.number().int().nonnegative().optional(),
	})
	.passthrough();

const newsItemSchema = z
	.object({
		title: z.string(),
		summary: z.string(),
		sourceName: z.string(),
		sourceUrl: z.string(),
		topics: z.array(z.string()).default([]),
		postedAt: z.string(),
	})
	.passthrough();

const entryFilesSchema = z.object({
	files: z.array(
		z.object({
			content: z.string(),
			path: z.string(),
		}),
	),
	integrationPlan: z.string().optional(),
});

const entryListSchema = z
	.object({
		items: z.array(entrySchema),
		total: z.number().int().nonnegative().optional(),
		page: z.number().int().positive().optional(),
		limit: z.number().int().positive().optional(),
		pages: z.number().int().nonnegative().optional(),
		offset: z.number().int().nonnegative().optional(),
	})
	.passthrough();

const newsListSchema = z
	.object({
		items: z.array(newsItemSchema),
		total: z.number().int().nonnegative().optional(),
		page: z.number().int().positive().optional(),
		limit: z.number().int().positive().optional(),
	})
	.passthrough();

export type Entry = z.infer<typeof entrySchema>;
export type NewsItem = z.infer<typeof newsItemSchema>;
export type EntryList = z.infer<typeof entryListSchema>;
export type NewsList = z.infer<typeof newsListSchema>;
export type EntryFiles = z.infer<typeof entryFilesSchema>;

export type Pagination =
	| { readonly mode: "page"; readonly page: number }
	| { readonly mode: "offset"; readonly offset: number };

export interface EntryFilters {
	readonly query?: string;
	readonly kind?: CatalogEntryKind;
	readonly category?: string;
	readonly pricing?: string;
}

export interface ListEntriesOptions {
	readonly filters: EntryFilters;
	readonly limit: number;
	readonly pagination: Pagination;
	readonly token?: string | null;
	readonly signal?: AbortSignal;
}

export interface SearchSemanticOptions {
	readonly query: string;
	readonly kind?: CatalogEntryKind;
	readonly limit: number;
	readonly token: string;
	readonly signal?: AbortSignal;
}

export interface ListNewsOptions {
	readonly days: number;
	readonly limit: number;
	readonly page: number;
	readonly token?: string | null;
	readonly signal?: AbortSignal;
}

export interface GetEntryOptions {
	readonly kind: CatalogEntryKind;
	readonly slug: string;
	readonly token?: string | null;
	readonly signal?: AbortSignal;
}

export interface CatalogApi {
	getEntry(options: GetEntryOptions): Promise<Entry>;
	getEntryFiles(options: GetEntryOptions): Promise<EntryFiles>;
	getNews(options: ListNewsOptions): Promise<NewsList>;
	listEntries(options: ListEntriesOptions): Promise<EntryList>;
	semanticSearch(options: SearchSemanticOptions): Promise<EntryList>;
}

export type Fetcher = (
	input: RequestInfo | URL,
	init?: RequestInit,
) => Promise<Response>;

export const resolveApiBase = (
	env: Readonly<Record<string, string | undefined>> = process.env,
): string => {
	const configuredUrl = env.UPDATENIGHT_API_URL ?? DEFAULT_API_URL;
	let baseUrl: URL;
	try {
		baseUrl = new URL(configuredUrl);
	} catch (error) {
		throw new Error(
			"UPDATENIGHT_API_URL must be an absolute HTTP or HTTPS URL.",
			{
				cause: error,
			},
		);
	}

	const isLoopback =
		baseUrl.hostname === "localhost" ||
		baseUrl.hostname === "127.0.0.1" ||
		baseUrl.hostname === "[::1]";
	if (
		baseUrl.protocol !== "https:" &&
		!(baseUrl.protocol === "http:" && isLoopback)
	) {
		throw new Error("The Update Night API must use HTTPS outside localhost.");
	}
	if (baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
		throw new Error(
			"The Update Night API URL cannot contain credentials or a query.",
		);
	}

	return baseUrl.href.replace(/\/+$/, "");
};

export const buildEntriesUrl = (
	baseUrl: string,
	options: Pick<ListEntriesOptions, "filters" | "limit" | "pagination">,
): URL => {
	const url = new URL("/api/entries", baseUrl);
	url.searchParams.set("limit", String(options.limit));
	if (options.pagination.mode === "page") {
		url.searchParams.set("page", String(options.pagination.page));
	} else {
		url.searchParams.set("offset", String(options.pagination.offset));
	}
	const { category, kind, pricing, query } = options.filters;
	for (const [name, value] of [
		["q", query],
		["kind", kind],
		["category", category],
		["pricing", pricing],
	] as const) {
		if (value) {
			url.searchParams.set(name, value);
		}
	}
	return url;
};

const apiErrorSchema = z.object({ error: z.string().trim().min(1) });

/** The reason the API gives for a failed request, ready to add to a message. */
const failureReason = async (response: Response): Promise<string> => {
	try {
		const result = apiErrorSchema.safeParse(await response.json());
		return result.success ? ` (${terminalText(result.data.error)})` : "";
	} catch {
		// An error page of a proxy is not JSON and says nothing useful.
		return "";
	}
};

/** The API URL of one entry, or of one of its sub-resources with `suffix`. */
const entryUrl = (
	baseUrl: string,
	request: GetEntryOptions,
	suffix = "",
): URL =>
	new URL(
		"/api/entries/" +
			encodeURIComponent(request.kind) +
			"/" +
			encodeURIComponent(request.slug) +
			suffix,
		baseUrl,
	);

export const createApiClient = (
	options: { readonly baseUrl?: string; readonly fetcher?: Fetcher } = {},
): CatalogApi => {
	const baseUrl = resolveApiBase(
		options.baseUrl !== undefined
			? { UPDATENIGHT_API_URL: options.baseUrl }
			: process.env,
	);
	const fetcher = options.fetcher ?? fetch;

	const requestJson = async (
		url: URL,
		request: {
			readonly token?: string | null;
			readonly signal?: AbortSignal;
			readonly method?: "GET" | "POST";
			readonly body?: string;
		},
	): Promise<unknown> => {
		const headers = new Headers({ accept: "application/json" });
		if (request.token) {
			headers.set("authorization", `Bearer ${request.token}`);
		}
		if (request.body) {
			headers.set("content-type", "application/json");
		}

		const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
		const signal = request.signal
			? AbortSignal.any([request.signal, timeoutSignal])
			: timeoutSignal;
		const response = await fetcher(url, {
			method: request.method ?? "GET",
			headers,
			body: request.body,
			signal,
		});
		if (!response.ok) {
			throw new Error(
				"Update Night API request failed: " +
					response.status +
					" " +
					response.statusText +
					(await failureReason(response)),
			);
		}

		return response.json();
	};

	const listEntries = async (
		request: ListEntriesOptions,
	): Promise<EntryList> => {
		const url = buildEntriesUrl(baseUrl, request);
		const response = await requestJson(url, request);
		return entryListSchema.parse(response);
	};

	const getNews = async (request: ListNewsOptions): Promise<NewsList> => {
		const url = new URL("/api/news", baseUrl);
		url.searchParams.set("days", String(request.days));
		url.searchParams.set("page", String(request.page));
		url.searchParams.set("limit", String(request.limit));
		const response = await requestJson(url, request);
		return newsListSchema.parse(response);
	};

	const getEntry = async (request: GetEntryOptions): Promise<Entry> => {
		const response = await requestJson(entryUrl(baseUrl, request), request);
		return entrySchema.parse(response);
	};

	const getEntryFiles = async (
		request: GetEntryOptions,
	): Promise<EntryFiles> => {
		const response = await requestJson(
			entryUrl(baseUrl, request, "/files"),
			request,
		);
		return entryFilesSchema.parse(response);
	};

	const semanticSearch = async (
		request: SearchSemanticOptions,
	): Promise<EntryList> => {
		const url = new URL("/api/search", baseUrl);
		const body = JSON.stringify({
			q: request.query,
			kind: request.kind,
			limit: request.limit,
		});
		const response = await requestJson(url, {
			body,
			method: "POST",
			signal: request.signal,
			token: request.token,
		});
		return entryListSchema.parse(response);
	};

	return { getEntry, getEntryFiles, getNews, listEntries, semanticSearch };
};
