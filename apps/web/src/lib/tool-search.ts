import type { ToolChoice } from "@updatenight/ui/components/tool-combobox";
import { apiBase } from "./api-base";
import { apiErrorText, RefusedError, refusedText } from "./sponsor-checkout";

const HTTP_TOO_MANY = 429;
const SEARCH_LIMIT = 8;
const SEARCH_FAILED = "Search is not working right now. Try again in a moment.";

interface SearchItem {
	componentLibrarySlug?: string;
	entryId?: string;
	name?: string;
	tagline?: string;
}

/** Published entries by name, only of `kind` where the place is for one kind. */
export async function searchTools({
	base,
	fetcher = fetch,
	kind,
	q,
	signal,
}: {
	base: string;
	fetcher?: (url: string, init?: RequestInit) => Promise<Response>;
	kind: string | null;
	q: string;
	signal?: AbortSignal;
}): Promise<ToolChoice[]> {
	const res = await fetcher(`${base}/api/search`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		credentials: "include",
		body: JSON.stringify({ q, limit: SEARCH_LIMIT, ...(kind ? { kind } : {}) }),
		signal,
	});
	if (!res.ok) {
		throw new RefusedError(
			res.status === HTTP_TOO_MANY
				? await apiErrorText(res, SEARCH_FAILED)
				: SEARCH_FAILED
		);
	}
	const { items = [] } = (await res.json()) as { items?: SearchItem[] };
	return items.flatMap(({ componentLibrarySlug, entryId, name, tagline }) =>
		entryId && name
			? [{ detail: componentLibrarySlug || tagline, id: entryId, name }]
			: []
	);
}

/** The search of a tool field. It throws words that can be shown. */
export async function findTools(
	kind: string | null,
	q: string,
	signal: AbortSignal
): Promise<ToolChoice[]> {
	try {
		return await searchTools({ base: apiBase(), kind, q, signal });
	} catch (error) {
		throw new Error(refusedText(error, "The search did not work. Try again."));
	}
}
