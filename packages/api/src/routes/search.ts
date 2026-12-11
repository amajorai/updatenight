import { zValidator } from "@hono/zod-validator";
import { trustedApiMutation } from "@updatenight/config/security";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { withEntryBrands } from "../lib/entry-brands.ts";
import { runKeywordSearch, TEXT_SCORE } from "../lib/keyword-search.ts";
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
import { logSearchFailure, semanticSearchReady } from "../lib/search-mode.ts";
import type { AppEnv } from "../types.ts";

const search = new Hono<AppEnv>();

type LimitReason =
	| "anonymous_limit"
	| "daily_limit"
	| "global_budget"
	| "rate_limit";

const LIMIT_MESSAGES: Record<LimitReason, string> = {
	anonymous_limit:
		"Search limit for visitors reached. Sign in for a higher limit or try again later.",
	daily_limit: "Daily search limit of your plan reached.",
	global_budget:
		"Search for visitors is busy right now. Sign in or try again later.",
	rate_limit: "Too many searches in a short time. Try again in a minute.",
};

// The one answer of a limited search: 429 with a reason a client can act on.
function limited(
	c: Context<AppEnv>,
	reason: LimitReason,
	retryAfterSeconds: number
) {
	c.header("Retry-After", String(retryAfterSeconds));
	return c.json(
		{ error: LIMIT_MESSAGES[reason], reason, retryAfterSeconds },
		429
	);
}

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

// One item of the answer, the same in both modes.
function toItem(entry: EntryRow, score: number): EntryRow {
	const id = (entry._id as { toString(): string }).toString();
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
			: limited(c, "daily_limit", decision.retryAfterSeconds);
	}
	// Visitor: a limit per address. The address comes from the same helper
	// as the other public writes.
	try {
		await admitAnonymousSearch(publicWriteIdentity(c.req.raw.headers, null));
	} catch (error) {
		if (error instanceof SearchLimitError) {
			return limited(c, error.reason, error.retryAfterSeconds);
		}
		throw error;
	}
	return null;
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

	let searchResults: Awaited<ReturnType<typeof semanticSearch>>;
	try {
		searchResults = await semanticSearch(body.q, {
			kind: body.kind,
			limit: body.limit,
			// Visitors share one daily budget of provider calls. It is
			// charged only when the query is not in the cache, right
			// before the call. Accounts are bounded by their own limit.
			beforeUncachedEmbedding: user ? undefined : reserveAnonymousEmbedding,
		});
	} catch (error) {
		if (error instanceof SearchLimitError) {
			return limited(c, error.reason, error.retryAfterSeconds);
		}
		// The text of the query is kept out of the log.
		logSearchFailure(
			"semantic search failed, answered by keyword",
			error,
			body.q
		);
		return null;
	}

	if (searchResults.length === 0) {
		return answer(c, [], body.q, "semantic");
	}

	const entryIds = searchResults.map((r) => r.entryId);
	const filter: Record<string, unknown> = {
		_id: { $in: entryIds },
		// Only published entries are ever returned, to visitors and accounts.
		status: "published",
	};
	if (body.kind) {
		filter.kind = body.kind;
	}
	const entries = (await Entry.find(filter, LIST_FIELDS).lean()) as EntryRow[];
	const entryMap = new Map(
		entries.map((e) => [(e._id as { toString(): string }).toString(), e])
	);

	const items: EntryRow[] = [];
	for (const result of searchResults) {
		const entry = entryMap.get(result.entryId);
		if (entry && items.length < body.limit) {
			items.push(toItem(entry, result.score));
		}
	}
	return answer(c, items, body.q, "semantic");
}

// Search by keywords on the text index. It calls no provider and is charged
// to no budget and no plan.
async function keywordAnswer(
	c: Context<AppEnv>,
	body: SearchBody
): Promise<Response> {
	const { Entry } = await connectedDb();
	// Only published entries are ever returned, to visitors and accounts.
	const base: Record<string, unknown> = { status: "published" };
	if (body.kind) {
		base.kind = body.kind;
	}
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
				return limited(c, error.reason, error.retryAfterSeconds);
			}
			throw error;
		}
		return keywordAnswer(c, body);
	}
);

export { search };
