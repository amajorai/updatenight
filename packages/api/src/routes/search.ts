import { zValidator } from "@hono/zod-validator";
import { trustedApiMutation } from "@updatenight/config/security";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { withEntryBrands } from "../lib/entry-brands.ts";
import {
	planKeywordSearch,
	runKeywordSearch,
	sameText,
	TEXT_SCORE,
} from "../lib/keyword-search.ts";
import {
	admitAnonymousSearch,
	admitKeywordSearch,
	publicWriteIdentity,
	reserveAnonymousEmbedding,
	SearchLimitError,
} from "../lib/public-writes.ts";
import {
	consumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
} from "../lib/quota.ts";
import { searchLimited } from "../lib/search-limit-answer.ts";
import { logSearchFailure, semanticSearchReady } from "../lib/search-mode.ts";
import type { AppEnv } from "../types.ts";

const search = new Hono<AppEnv>();

type SearchMode = "keyword" | "semantic";
type EntryRow = Record<string, unknown>;

interface SearchUser {
	email: string;
	id: string;
	name?: string | null;
}

interface SearchBody {
	kind?: (typeof CATALOG_ENTRY_KINDS)[number];
	limit: number;
	q: string;
}

// What both modes read from an entry, and nothing more.
const LIST_FIELDS = {
	_id: 1,
	kind: 1,
	slug: 1,
	name: 1,
	tagline: 1,
	categories: 1,
	tags: 1,
	pricing: 1,
	ogImage: 1,
	logo: 1,
	homepageUrl: 1,
	repoUrl: 1,
	"github.stars": 1,
	screenshots: 1,
	componentLibrarySlug: 1,
	componentSlug: 1,
	componentPreview: 1,
	status: 1,
	// Names the maker, which the answer carries as `brand`.
	brandId: 1,
} as const;

/** The public part of an entry's GitHub record: its star count, when read. */
function githubStars(github: unknown): { stars: number } | undefined {
	const stars = (github as { stars?: unknown } | undefined)?.stars;
	return typeof stars === "number" ? { stars } : undefined;
}

const idOf = (entry: EntryRow) =>
	(entry._id as { toString(): string }).toString();

// One item of the answer, the same in both modes.
function toItem(entry: EntryRow, score: number): EntryRow {
	const id = idOf(entry);
	return {
		_id: id,
		entryId: id,
		score,
		kind: entry.kind,
		slug: entry.slug,
		name: entry.name,
		tagline: entry.tagline,
		categories: entry.categories,
		tags: entry.tags,
		pricing: entry.pricing,
		ogImage: entry.ogImage,
		logo: entry.logo,
		homepageUrl: entry.homepageUrl,
		repoUrl: entry.repoUrl,
		// Only the star count of the GitHub watch is public.
		github: githubStars(entry.github),
		screenshots: entry.screenshots,
		componentLibrarySlug: entry.componentLibrarySlug,
		componentSlug: entry.componentSlug,
		componentPreview: entry.componentPreview,
		status: entry.status,
		brandId: entry.brandId,
	};
}

// The one answer of a search, the same shape in both modes: the found
// entries, each with its maker (one publisher query for all of them).
// `blurred` is always false and stays only for old clients.
async function answer(
	c: Context<AppEnv>,
	found: EntryRow[],
	query: string,
	mode: SearchMode
) {
	const items = await withEntryBrands(found);
	return c.json({ items, total: items.length, query, mode, blurred: false });
}

// Charges a semantic search to the plan of the account or to the limit of
// the visitor's address. Returns the 429 answer when the limit is reached.
async function chargeSemanticSearch(
	c: Context<AppEnv>,
	user: SearchUser | null
): Promise<Response | null> {
	if (user) {
		// Signed in: the limit of the account's plan.
		const tier = await getUserTier(user.id);
		const orgId = await getOrCreatePersonalOrg(user.id, user.name, user.email);
		const decision = await consumeQuota(orgId, tier, "search");
		return decision.allowed
			? null
			: searchLimited(c, "daily_limit", decision.retryAfterSeconds);
	}
	// Visitor: a limit per address. The address comes from the same helper
	// as the other public writes.
	try {
		await admitAnonymousSearch(publicWriteIdentity(c.req.raw.headers, null));
	} catch (error) {
		if (error instanceof SearchLimitError) {
			return searchLimited(c, error.reason, error.retryAfterSeconds);
		}
		throw error;
	}
	return null;
}

type EntryModel = typeof import("@updatenight/db").Entry;

// The index still knows entries that were archived or merged. It is asked for
// more entries than the answer holds, so that those take no place in it.
const INDEX_MARGIN = 3;
// Asked once more with this one when the first answer held too many of them.
const WIDE_INDEX_MARGIN = 15;

// Only published entries are ever returned, to visitors and accounts.
function publishedFilter(body: SearchBody): Record<string, unknown> {
	return body.kind
		? { status: "published", kind: body.kind }
		: { status: "published" };
}

/** The published entries among the ids the index named, in that order. */
async function publishedEntries(
	Entry: EntryModel,
	body: SearchBody,
	ids: string[]
): Promise<EntryRow[]> {
	if (ids.length === 0) {
		return [];
	}
	const rows = (await Entry.find(
		{ _id: { $in: ids }, ...publishedFilter(body) },
		LIST_FIELDS
	).lean()) as EntryRow[];
	const byId = new Map(rows.map((row) => [idOf(row), row]));
	return ids.map((id) => byId.get(id)).filter((row) => row !== undefined);
}

/**
 * The published entries whose name is the query, in any case. The index may
 * not know them yet. The text index finds the candidates; a failure only
 * leaves these entries out.
 */
async function entriesNamed(
	Entry: EntryModel,
	body: SearchBody
): Promise<EntryRow[]> {
	const plan = planKeywordSearch(body.q);
	if (!plan) {
		return [];
	}
	try {
		return (await Entry.find(
			{
				...publishedFilter(body),
				$text: { $search: plan.textSearch },
				name: sameText(plan.query),
			},
			LIST_FIELDS
		)
			.sort({ _id: 1 })
			.limit(body.limit)
			.lean()) as EntryRow[];
	} catch (error) {
		logSearchFailure("name lookup failed, left out", error, body.q);
		return [];
	}
}

/** Entries with the searched name first, then the others, each one once. */
function rankedItems(
	named: EntryRow[],
	found: EntryRow[],
	scores: Map<string, number>,
	limit: number
): EntryRow[] {
	const scoreOf = (entry: EntryRow) => scores.get(idOf(entry)) ?? 0;
	const items = new Map<string, EntryRow>();
	for (const entry of named.toSorted((a, b) => scoreOf(b) - scoreOf(a))) {
		items.set(idOf(entry), toItem(entry, 1));
	}
	for (const entry of found) {
		if (!items.has(idOf(entry))) {
			items.set(idOf(entry), toItem(entry, scoreOf(entry)));
		}
	}
	return [...items.values()].slice(0, limit);
}

// Search by meaning. Returns null when the semantic call failed, so that the
// caller answers by keywords instead.
async function semanticAnswer(
	c: Context<AppEnv>,
	body: SearchBody,
	user: SearchUser | null
): Promise<Response | null> {
	const [{ semanticSearch }, { connectMongo, Entry }] = await Promise.all([
		import("@updatenight/ai"),
		import("@updatenight/db"),
	]);
	await connectMongo();

	const askIndex = (limit: number) =>
		semanticSearch(body.q, {
			kind: body.kind,
			limit,
			// Visitors share one daily budget of provider calls. It is
			// charged only when the query is not in the cache, right
			// before the call. Accounts are bounded by their own limit.
			beforeUncachedEmbedding: user ? undefined : reserveAnonymousEmbedding,
		});
	const load = (results: Awaited<ReturnType<typeof askIndex>>) =>
		publishedEntries(
			Entry,
			body,
			results.map((result) => result.entryId)
		);

	let results: Awaited<ReturnType<typeof askIndex>>;
	try {
		results = await askIndex(body.limit * INDEX_MARGIN);
	} catch (error) {
		if (error instanceof SearchLimitError) {
			return searchLimited(c, error.reason, error.retryAfterSeconds);
		}
		// The text of the query is kept out of the log.
		logSearchFailure(
			"semantic search failed, answered by keyword",
			error,
			body.q
		);
		return null;
	}

	const [firstFound, named] = await Promise.all([
		load(results),
		entriesNamed(Entry, body),
	]);
	let found = firstFound;
	if (
		found.length < body.limit &&
		results.length >= body.limit * INDEX_MARGIN
	) {
		try {
			// The query is in the cache by now: no provider call.
			const wider = await askIndex(body.limit * WIDE_INDEX_MARGIN);
			found = await load(wider);
			results = wider;
		} catch (error) {
			logSearchFailure("wider search failed, answer is short", error, body.q);
		}
	}

	const scores = new Map(
		results.map((result) => [result.entryId, result.score])
	);
	return answer(
		c,
		rankedItems(named, found, scores, body.limit),
		body.q,
		"semantic"
	);
}

// Search by keywords on the text index. It calls no provider and is charged
// to no budget and no plan.
async function keywordAnswer(
	c: Context<AppEnv>,
	body: SearchBody
): Promise<Response> {
	const { Entry } = await connectedDb();
	const base = publishedFilter(body);
	const { items } = await runKeywordSearch<EntryRow>(
		body.q,
		{
			byText: async (textSearch) =>
				(await Entry.find(
					{ ...base, $text: { $search: textSearch } },
					{ ...LIST_FIELDS, score: TEXT_SCORE }
				)
					.sort({ score: TEXT_SCORE, _id: 1 })
					.limit(body.limit)
					.lean()) as EntryRow[],
			byPrefix: async (prefixPattern) =>
				(await Entry.find(
					{ ...base, name: { $regex: prefixPattern, $options: "i" } },
					LIST_FIELDS
				)
					.sort({ name: 1, _id: 1 })
					.limit(body.limit)
					.lean()) as EntryRow[],
		},
		(error) =>
			logSearchFailure(
				"text index lookup failed, answered by name",
				error,
				body.q
			)
	);
	return answer(
		c,
		items.map((entry) =>
			toItem(entry, typeof entry.score === "number" ? entry.score : 0)
		),
		body.q,
		"keyword"
	);
}

search.post(
	"/",
	zValidator(
		"json",
		z.object({
			q: z.string().min(1).max(500),
			kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
			limit: z.coerce.number().min(1).max(50).default(24),
		})
	),
	async (c) => {
		if (!trustedApiMutation(c.req.raw.headers, c.req.url, process.env)) {
			return c.json({ error: "Forbidden origin" }, 403);
		}
		const user = c.get("user") as SearchUser | null;
		const body = c.req.valid("json");

		if (await semanticSearchReady()) {
			const refusal = await chargeSemanticSearch(c, user);
			if (refusal) {
				return refusal;
			}
			const answered = await semanticAnswer(c, body, user);
			if (answered) {
				return answered;
			}
			// The semantic call failed. This request passed the semantic
			// limits above, which are the tighter ones, so it is answered by
			// keyword without a second admission.
			return keywordAnswer(c, body);
		}

		// Keyword mode: no embedding provider, or no vectors in the store.
		// Nothing is charged; a plain rate limit per caller stays.
		try {
			await admitKeywordSearch(
				publicWriteIdentity(c.req.raw.headers, user?.id ?? null)
			);
		} catch (error) {
			if (error instanceof SearchLimitError) {
				return searchLimited(c, error.reason, error.retryAfterSeconds);
			}
			throw error;
		}
		return keywordAnswer(c, body);
	}
);

export { search };
