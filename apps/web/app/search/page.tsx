import type { CatalogEntryKind, ComponentPreview } from "@updatenight/types";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NO_INDEX } from "@/src/lib/site";
import { SearchClient } from "./search-client";
import type { SearchEntry } from "./types";

interface ApiSearchItem {
	categories: string[];
	componentLibrarySlug?: string;
	componentPreview?: ComponentPreview;
	componentSlug?: string;
	entryId: string;
	kind: CatalogEntryKind;
	name: string;
	ogImage?: string;
	pricing: string;
	score: number;
	screenshots?: string[];
	slug: string;
	status: string;
	tagline: string;
	tags?: string[];
}

type ApiSearchResponse =
	| { blurred: true; count: number }
	| { items: ApiSearchItem[]; total: number; query: string; blurred: boolean };

interface SearchResult {
	blurred: boolean;
	items: SearchEntry[];
	query: string;
}

export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<{ q?: string; kind?: string }>;
}): Promise<Metadata> {
	const { q } = await searchParams;
	return {
		title: q ? `Search: ${q}` : "Search",
		robots: NO_INDEX,
	};
}

async function doSearch(
	q: string,
	kind: string | undefined,
	cookie: string
): Promise<SearchResult> {
	if (!q.trim()) {
		return { items: [], blurred: false, query: "" };
	}
	try {
		const body: Record<string, unknown> = { q };
		if (kind) {
			body.kind = kind;
		}

		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL ?? ""}/api/search`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: new URL(
						process.env.NEXT_PUBLIC_SERVER_URL ?? "http://localhost:3000"
					).origin,
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(body),
				cache: "no-store",
			}
		);

		if (!res.ok) {
			return { items: [], blurred: false, query: q };
		}

		const json = (await res.json()) as ApiSearchResponse;

		if ("blurred" in json && json.blurred) {
			return { items: [], blurred: true, query: q };
		}

		const full = json as {
			items: ApiSearchItem[];
			total: number;
			query: string;
			blurred: boolean;
		};

		const items: SearchEntry[] = full.items.map((e) => ({
			_id: e.entryId,
			kind: e.kind,
			slug: e.slug,
			name: e.name,
			tagline: e.tagline,
			pricing: e.pricing as
				| "free"
				| "freemium"
				| "paid"
				| "open-source"
				| "unknown",
			categories: e.categories,
			ogImage: e.ogImage,
			componentLibrarySlug: e.componentLibrarySlug,
			componentPreview: e.componentPreview,
			componentSlug: e.componentSlug,
			screenshots: e.screenshots ?? [],
			sponsored: false,
			featured: false,
			tags: e.tags ?? [],
		}));

		return { items, blurred: false, query: q };
	} catch {
		return { items: [], blurred: false, query: q };
	}
}

export default async function SearchPage({
	searchParams,
}: {
	searchParams: Promise<{ q?: string; kind?: string }>;
}) {
	const { q = "", kind } = await searchParams;

	const headersList = await headers();
	const cookie = headersList.get("cookie") ?? "";

	const { items, blurred, query } = await doSearch(q, kind, cookie);

	return (
		<SearchClient
			initialBlurred={blurred}
			initialItems={items}
			initialQuery={query}
		/>
	);
}
