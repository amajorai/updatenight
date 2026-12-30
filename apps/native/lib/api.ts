import { getCookie } from "@better-auth/expo/client";
import { env } from "@updatenight/env/native";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export const BASE = env.EXPO_PUBLIC_SERVER_URL;
const COOKIE_KEY = "updatenight_cookie";
/** How long to wait for an answer: Android itself never gives up. */
export const REQUEST_TIMEOUT_MS = 30_000;

let sessionLost: () => void = () => undefined;

/** Names who to tell when the API no longer takes the saved session. */
export function onSessionLost(listener: () => void): void {
	sessionLost = listener;
}

export async function getHeaders(): Promise<Record<string, string>> {
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
	};
	if (Platform.OS === "web") {
		// Browsers set Origin themselves and ignore a scripted value. The session
		// cookie travels through `credentials: "include"` in apiFetch.
		return headers;
	}
	// Native has no browser Origin, and the API rejects cookie requests without a
	// trusted one, so send the API origin explicitly.
	headers.Origin = new URL(BASE).origin;
	const stored = await SecureStore.getItemAsync(COOKIE_KEY);
	const cookie = getCookie(stored ?? "{}");
	if (cookie) {
		headers.Cookie = cookie;
	}
	return headers;
}

/** An error answer of the API, with the message it sent when it sent one. */
export class ApiError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

/** The JSON of an answer, or an ApiError with the API's own words. */
export async function jsonOrThrow<T>(res: Response): Promise<T> {
	if (res.ok) {
		return (await res.json()) as T;
	}
	let message = `Something went wrong (${res.status}).`;
	try {
		const body = (await res.json()) as { error?: unknown };
		if (typeof body.error === "string" && body.error) {
			message = body.error;
		}
	} catch {
		// Not JSON: keep the plain message.
	}
	throw new ApiError(res.status, message);
}

export async function apiFetch(
	url: string,
	init?: RequestInit,
): Promise<Response> {
	const headers = await getHeaders();
	const credentials: RequestCredentials | undefined =
		Platform.OS === "web" ? "include" : init?.credentials;
	const limit = new AbortController();
	const timer = setTimeout(() => limit.abort(), REQUEST_TIMEOUT_MS);
	let res: Response;
	try {
		res = await fetch(url, {
			...init,
			...(credentials ? { credentials } : {}),
			headers: { ...headers, ...init?.headers },
			signal: init?.signal ?? limit.signal,
		});
	} finally {
		clearTimeout(timer);
	}
	if (res.status === 401 && Platform.OS !== "web") {
		await SecureStore.deleteItemAsync(COOKIE_KEY);
		await SecureStore.deleteItemAsync("updatenight_session_data");
		if (headers.Cookie) {
			sessionLost();
		}
	}
	return res;
}

const ENTRY_KINDS = [
	"tool",
	"skill",
	"mcp",
	"component",
	"component-library",
] as const;

/** The kinds the search and Saved can answer, each with its own page. */
export type EntryKind = (typeof ENTRY_KINDS)[number];

/** The kind of an entry's page address; a tool when it names none. */
export function entryKindFrom(value: string | undefined): EntryKind {
	return ENTRY_KINDS.find((kind) => kind === value) ?? "tool";
}

/** The maker of an entry, as the entry lists answer it. */
export interface EntryBrand {
	logo?: string | null;
	name: string;
	slug: string;
	verified?: boolean;
}

export interface Entry {
	_id: string;
	brand?: EntryBrand | null;
	categories: string[];
	description?: string;
	docsUrl?: string;
	featured?: boolean;
	github?: { stars?: number } | null;
	homepageUrl?: string;
	kind: EntryKind;
	name: string;
	ogImage?: string;
	pricing?: string;
	repoUrl?: string;
	slug: string;
	sourceUrl?: string;
	status?: string;
	tagline: string;
	tags?: string[];
}

export interface EntriesResponse {
	items: Entry[];
	limit: number;
	page: number;
	pages: number;
	total: number;
}

/** The news outlet a story comes from. */
export interface NewsOutlet {
	logo?: string | null;
	name: string;
	slug: string;
}

export interface NewsItem {
	_id: string;
	category?: string;
	image?: string;
	keyTakeaways?: string[];
	outlet?: NewsOutlet | null;
	postedAt: string;
	sentiment?: "positive" | "neutral" | "negative" | "controversial";
	sourceName?: string;
	sourceUrl: string;
	summary: string;
	title: string;
	topics?: string[];
	whyItMatters?: string;
}

export interface NewsResponse {
	items: NewsItem[];
	limit: number;
	page: number;
	total: number;
}

export interface SearchResult {
	categories: string[];
	entryId: string;
	github?: { stars?: number } | null;
	kind: EntryKind;
	name: string;
	ogImage?: string;
	pricing?: string;
	score?: number;
	slug: string;
	tagline: string;
}

export interface SearchResponse {
	blurred: boolean;
	items: SearchResult[];
	query: string;
	total: number;
}

function withParams(
	path: string,
	params?: Record<string, string | number | undefined>,
): string {
	const url = new URL(`${BASE}${path}`);
	for (const [key, value] of Object.entries(params ?? {})) {
		if (value !== undefined && value !== "") {
			url.searchParams.set(key, String(value));
		}
	}
	return url.toString();
}

export async function getEntries(params?: {
	kind?: EntryKind;
	category?: string;
	q?: string;
	page?: number;
	limit?: number;
}): Promise<EntriesResponse> {
	const res = await apiFetch(withParams("/api/entries", params));
	return jsonOrThrow<EntriesResponse>(res);
}

export async function getEntry(kind: EntryKind, slug: string): Promise<Entry> {
	const res = await apiFetch(
		`${BASE}/api/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}`,
	);
	return jsonOrThrow<Entry>(res);
}

export async function getNews(params?: {
	page?: number;
	limit?: number;
}): Promise<NewsResponse> {
	const res = await apiFetch(withParams("/api/news", params));
	return jsonOrThrow<NewsResponse>(res);
}

export async function getNewsStory(id: string): Promise<NewsItem> {
	const res = await apiFetch(`${BASE}/api/news/${encodeURIComponent(id)}`);
	return jsonOrThrow<NewsItem>(res);
}

export async function searchEntries(body: {
	q: string;
	kind?: EntryKind;
	limit?: number;
}): Promise<SearchResponse> {
	const res = await apiFetch(`${BASE}/api/search`, {
		method: "POST",
		body: JSON.stringify(body),
	});
	return jsonOrThrow<SearchResponse>(res);
}
