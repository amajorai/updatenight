import {
	isSponsorKind,
	needsEntry,
	SPONSOR_KIND_LABELS,
} from "@updatenight/config/sponsor-plans";
import { apiErrorText, RefusedError } from "@/src/lib/sponsor-checkout";

/** An entry of the catalog as the tool field shows it. */
export interface ToolChoice {
	/** Its library or its tagline, to tell two entries of one name apart. */
	detail?: string;
	id: string;
	name: string;
}

/** What was bought with the link the form was opened with. */
export interface SponsorSetup {
	/** The entry the place shows now. */
	entry: ToolChoice | null;
	kind: string | null;
	slot: string;
}

export type SetupLoad =
	| { setup: SponsorSetup; state: "ready" }
	| { state: "ended" }
	| { state: "failed" }
	| { state: "loading" }
	| { state: "unknown" };

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

interface ApiCall {
	base: string;
	fetcher?: Fetcher;
	signal?: AbortSignal;
}

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const SEARCH_LIMIT = 8;
const SEARCH_FAILED = "Search is not working right now. Try again in a moment.";

/** From this many letters on, the field searches. */
export const SEARCH_MIN_LETTERS = 2;

/** Asks the API what the link is for. Never throws. */
export async function loadSetup({
	base,
	fetcher = fetch,
	signal,
	token,
}: ApiCall & { token: string }): Promise<SetupLoad> {
	try {
		const res = await fetcher(
			`${base}/api/sponsorships/onboard?token=${encodeURIComponent(token)}`,
			{ signal }
		);
		if (res.ok) {
			return { setup: (await res.json()) as SponsorSetup, state: "ready" };
		}
		// Only the API's own words say something about the link. A plain 404
		// comes from a server that does not know this address.
		if (!(await apiErrorText(res, ""))) {
			return { state: "failed" };
		}
		if (res.status === HTTP_NOT_FOUND) {
			return { state: "unknown" };
		}
		return { state: res.status === HTTP_CONFLICT ? "ended" : "failed" };
	} catch {
		return { state: "failed" };
	}
}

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
}: ApiCall & { kind: string | null; q: string }): Promise<ToolChoice[]> {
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

/** Says which entries can be picked for the place. */
export function toolHint({ kind }: Pick<SponsorSetup, "kind">): string {
	return isSponsorKind(kind)
		? `Your place is in the list “${SPONSOR_KIND_LABELS[kind]}”, so you can only pick from that list.`
		: "Type its name and pick it from the list.";
}

/** Whether the form can be sent as it is, or still has to ask for the tool. */
export function toolMissing(
	setup: SponsorSetup,
	tool: ToolChoice | null,
	notListed: boolean
): boolean {
	return needsEntry(setup.slot) && !tool && !notListed;
}
