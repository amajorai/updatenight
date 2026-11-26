import { getCookie } from "@better-auth/expo/client";
import { env } from "@updatenight/env/native";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const BASE = env.EXPO_PUBLIC_SERVER_URL;
const COOKIE_KEY = "updatenight_cookie";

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

async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
	const headers = await getHeaders();
	const credentials: RequestCredentials | undefined =
		Platform.OS === "web" ? "include" : init?.credentials;
	const res = await fetch(url, {
		...init,
		...(credentials ? { credentials } : {}),
		headers: { ...headers, ...init?.headers },
	});
	if (res.status === 401 && Platform.OS !== "web") {
		await SecureStore.deleteItemAsync(COOKIE_KEY);
		await SecureStore.deleteItemAsync("updatenight_session_data");
	}
	return res;
}

export type EntryKind = "tool" | "skill" | "mcp";

export interface Entry {
	_id: string;
	kind: EntryKind;
	slug: string;
	name: string;
	tagline: string;
	description?: string;
	categories: string[];
	tags?: string[];
	pricing: string;
	ogImage?: string;
	homepageUrl?: string;
	sourceUrl?: string;
	featured: boolean;
	status: string;
}

export interface EntriesResponse {
	items: Entry[];
	total: number;
	page: number;
	limit: number;
	pages: number;
}

export interface NewsItem {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName?: string;
	postedAt: string;
	topics: string[];
	sentiment: "positive" | "neutral" | "negative" | "controversial";
	category: string;
	keyTakeaways: string[];
	whyItMatters?: string;
	aiProcessed: boolean;
}

export interface NewsResponse {
	items: NewsItem[];
	total: number;
	page: number;
	limit: number;
}

export interface SearchResult {
	entryId: string;
	score: number;
	kind: EntryKind;
	slug: string;
	name: string;
	tagline: string;
	categories: string[];
	pricing: string;
	ogImage?: string;
}

export interface SearchResponse {
	items: SearchResult[];
	total: number;
	query: string;
	blurred: boolean;
}

export async function getEntries(params?: {
	kind?: EntryKind;
	category?: string;
	q?: string;
	page?: number;
	limit?: number;
}): Promise<EntriesResponse> {
	const url = new URL(`${BASE}/api/entries`);
	if (params) {
		for (const [k, v] of Object.entries(params)) {
			if (v !== undefined) url.searchParams.set(k, String(v));
		}
	}
	const res = await apiFetch(url.toString());
	if (!res.ok) throw new Error(`API error ${res.status}`);
	return res.json();
}

export async function getEntry(
	kind: EntryKind,
	slug: string,
): Promise<Entry> {
	const url = `${BASE}/api/entries/${kind}/${slug}`;
	const res = await apiFetch(url);
	if (!res.ok) throw new Error(`API error ${res.status}`);
	return res.json();
}

export async function getNews(params?: {
	days?: number;
	page?: number;
	limit?: number;
}): Promise<NewsResponse> {
	const url = new URL(`${BASE}/api/news`);
	if (params) {
		for (const [k, v] of Object.entries(params)) {
			if (v !== undefined) url.searchParams.set(k, String(v));
		}
	}
	const res = await apiFetch(url.toString());
	if (!res.ok) throw new Error(`API error ${res.status}`);
	return res.json();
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
	if (!res.ok) throw new Error(`API error ${res.status}`);
	return res.json();
}
