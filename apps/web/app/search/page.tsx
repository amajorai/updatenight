import type { CatalogEntryKind, ComponentPreview } from "@updatenight/types";
import type { Metadata } from "next";
import { headers } from "next/headers";
import {
	type EntryMaker,
	entryGithub,
	entryMaker,
	entryOwnLogo,
} from "@/src/lib/catalog-entry";
import { SEARCH_LIMIT } from "@/src/lib/search-count";
import { NO_INDEX } from "@/src/lib/site";
import { apiErrorText } from "@/src/lib/sponsor-checkout";
import { type SearchParams, searchFromAddress } from "./address";
import { searchRequestHeaders } from "./request-headers";
import { SearchClient } from "./search-client";
import type { SearchEntry } from "./types";

const HTTP_TOO_MANY = 429;
const LIMIT_REACHED = "The search limit is reached. Try again later.";

interface ApiSearchItem {
	brand?: EntryMaker | null;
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

// The API answers every search with a list, by meaning ("semantic") or by
// keyword. `blurred` is always false there now; the first shape stays only
// so that an old server is still read correctly.
type ApiSearchResponse =
	| { blurred: true; count: number }
	| {
			items: ApiSearchItem[];
			total: number;
			query: string;
			mode?: "semantic" | "keyword";
			blurred: boolean;
	  };

interface SearchResult {
	blurred: boolean;
	/** The search was not done: this is not "no results". */
	failed?: boolean;
	items: SearchEntry[];
	/** Why it was not done, in the words of the API, when a limit is reached. */
	limit?: string;
	query: string;
}

export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
	const { q } = searchFromAddress(await searchParams);
	return {
		title: q ? `Search: ${q}` : "Search",
		robots: NO_INDEX,
	};
}

async function doSearch(
	q: string,
	kind: CatalogEntryKind | undefined,
	visitor: Headers
): Promise<SearchResult> {
	if (!q.trim()) {
		return { items: [], blurred: false, query: "" };
	}
	try {
		const body: Record<string, unknown> = { limit: SEARCH_LIMIT, q };
		if (kind) {
			body.kind = kind;
		}

		const res = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL ?? ""}/api/search`,
			{
				method: "POST",
				headers: searchRequestHeaders(
					visitor,
					process.env.NEXT_PUBLIC_SERVER_URL
				),
				body: JSON.stringify(body),
				cache: "no-store",
			}
		);

		if (!res.ok) {
			const limit =
				res.status === HTTP_TOO_MANY
					? await apiErrorText(res, LIMIT_REACHED)
					: undefined;
			return { items: [], blurred: false, failed: true, limit, query: q };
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
			logo: entryOwnLogo(e),
			github: entryGithub(e),
			componentLibrarySlug: e.componentLibrarySlug,
			componentPreview: e.componentPreview,
			componentSlug: e.componentSlug,
			screenshots: e.screenshots ?? [],
			sponsored: false,
			featured: false,
			tags: e.tags ?? [],
			brand: entryMaker(e),
		}));

		return { items, blurred: false, query: q };
	} catch {
		return { items: [], blurred: false, failed: true, query: q };
	}
}

export default async function SearchPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	const { q, kind } = searchFromAddress(await searchParams);

	const { items, blurred, failed, limit, query } = await doSearch(
		q,
		kind,
		await headers()
	);

	return (
		<SearchClient
			initialBlurred={blurred}
			initialFailed={failed}
			initialItems={items}
			initialKind={kind}
			initialLimit={limit}
			initialQuery={query}
		/>
	);
}
