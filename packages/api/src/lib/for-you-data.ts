import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { publicPost } from "../routes/community-public-shapes.ts";
import { LISTED } from "../routes/community-visibility.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { entryBrandsOf, withEntryBrandsFrom } from "./entry-brands.ts";
import { FEED_ENTRY_FIELDS } from "./entry-list-query.ts";
import {
	buildProfile,
	type FeatureKey,
	type ForYouAction,
	type ForYouCandidate,
	type ForYouSignal,
	type ForYouTargetType,
	featuresOf,
	rankForYou,
	topFeatures,
} from "./for-you-rank.ts";
import {
	freshness,
	postPopularity,
	starsPopularity,
} from "./for-you-scores.ts";
import { NEWS_LIST_FIELDS } from "./news-list.ts";
import { withOutlets } from "./news-outlets.ts";

/**
 * For you, the reads: the signals of a person (from the browser, and from
 * the account when signed in) and the candidates their taste points to.
 */

type Row = Record<string, unknown> & { _id: unknown };
/** A row that may name its maker or outlet, so the brand helpers accept it. */
type Linked = Row & { brandId?: unknown };

/** A signal as the browser or the signal store names it: a card and when. */
export interface SignalRef {
	action: ForYouAction;
	at: Date;
	id: string;
	type: ForYouTargetType;
}

/** A pick of the onboarding, as the browser keeps it. */
export interface PickRef {
	categories: string[];
	id: string;
	kind: string;
	name: string;
}

interface Resolved {
	features: FeatureKey[];
	label: string;
}

const DAY_MS = 86_400_000;

/** How far back For you looks for news. */
const NEWS_DAYS = 14;

function ids(refs: readonly { id: string }[]) {
	return [...new Set(refs.map((ref) => ref.id).filter(isObjectId))];
}

/** Categories and makers of entries, by id, to tie stories to the catalog. */
async function entryFacts(entryIds: readonly unknown[]) {
	const { Entry } = await import("@updatenight/db");
	const wanted = [...new Set(entryIds.map(String))].filter(isObjectId);
	if (wanted.length === 0) {
		return new Map<string, Row>();
	}
	const rows = (await Entry.find({ _id: { $in: wanted } })
		.select("name categories kind brandId tags")
		.lean()) as Row[];
	return new Map(rows.map((row) => [String(row._id), row]));
}

function newsFeatures(story: Row, related: Map<string, Row>): FeatureKey[] {
	const linked = ((story.relatedEntries as unknown[]) ?? [])
		.map((id) => related.get(String(id)))
		.filter((row): row is Row => Boolean(row));
	return [
		// The outlet first: it is the source that should not repeat too close.
		// Most outlets have no brand yet, so their name stands in for one.
		...featuresOf({ brand: story.brandId ?? story.sourceName, kind: "news" }),
		...featuresOf({ topics: story.topics as unknown[] }),
		...linked.flatMap((row) =>
			featuresOf({
				brand: row.brandId,
				categories: row.categories as unknown[],
			})
		),
	].filter((key, index, all) => all.indexOf(key) === index);
}

function postFeatures(post: Pick<CommunityPostRecord, "authorId" | "tags">) {
	return featuresOf({ author: post.authorId, kind: "post", tags: post.tags });
}

/** The features and the name of every card the signals are about. */
async function resolveTargets(
	refs: readonly { id: string; type: ForYouTargetType }[]
): Promise<Map<string, Resolved>> {
	const { CommunityPost, News } = await import("@updatenight/db");
	const of = (type: ForYouTargetType) =>
		ids(refs.filter((ref) => ref.type === type));
	const [entries, stories, posts] = await Promise.all([
		entryFacts(of("entry")),
		of("news").length > 0
			? (News.find({ _id: { $in: of("news") } })
					.select("sourceName brandId topics relatedEntries")
					.lean() as Promise<Row[]>)
			: Promise.resolve([] as Row[]),
		of("post").length > 0
			? CommunityPost.find({ _id: { $in: of("post") } })
					.select("authorId authorName tags")
					.lean<CommunityPostRecord[]>()
			: Promise.resolve([] as CommunityPostRecord[]),
	]);
	const related = await entryFacts(
		stories.flatMap((story) => (story.relatedEntries as unknown[]) ?? [])
	);
	const out = new Map<string, Resolved>();
	for (const [id, row] of entries) {
		out.set(`entry:${id}`, {
			features: featuresOf({
				brand: row.brandId,
				categories: row.categories as unknown[],
				kind: row.kind,
				tags: row.tags as unknown[],
			}),
			label: String(row.name),
		});
	}
	for (const story of stories) {
		out.set(`news:${String(story._id)}`, {
			features: newsFeatures(story, related),
			label: String(story.sourceName ?? "that story"),
		});
	}
	for (const post of posts) {
		out.set(`post:${String(post._id)}`, {
			features: postFeatures(post),
			label: `${post.authorName}'s post`,
		});
	}
	return out;
}

const when = (value: unknown) =>
	value instanceof Date ? value : new Date(String(value));

/** A reply as a signal on what its thread hangs from: a post or an item. */
function repliedSignal(row: Row): SignalRef[] {
	const at = when(row.createdAt);
	const item = row.target as { itemId: string; itemType: "entry" | "news" };
	const id = item?.itemId ?? row.rootId ?? row.replyToId;
	const type = item?.itemType ?? "post";
	return id ? [{ action: "comment", at, id: String(id), type }] : [];
}

/** What the account did: saves, entry page views, likes, replies, card signals. */
async function accountSignals(userId: string): Promise<SignalRef[]> {
	const { CommunityPost, FeedSignal, Save, View } = await import(
		"@updatenight/db"
	);
	const objectUser = isObjectId(userId);
	const [saves, views, liked, replied, stored] = await Promise.all([
		objectUser
			? (Save.find({ userId, organizationId: null })
					.sort({ createdAt: -1 })
					.limit(100)
					.select("entryId createdAt")
					.lean() as Promise<Row[]>)
			: Promise.resolve([] as Row[]),
		objectUser
			? (View.find({ userId })
					.sort({ createdAt: -1 })
					.limit(200)
					.select("entryId createdAt")
					.lean() as Promise<Row[]>)
			: Promise.resolve([] as Row[]),
		CommunityPost.find({ likedBy: userId })
			.sort({ updatedAt: -1 })
			.limit(100)
			.select("_id updatedAt")
			.lean() as Promise<Row[]>,
		// The person's replies, each a sign of interest in what it answers.
		CommunityPost.find({ authorId: userId, type: "reply" })
			.sort({ createdAt: -1 })
			.limit(50)
			.select("createdAt replyToId rootId target")
			.lean() as Promise<Row[]>,
		FeedSignal.find({ userId })
			.sort({ createdAt: -1 })
			.limit(500)
			.select("action targetType targetId createdAt")
			.lean() as Promise<Row[]>,
	]);
	return [
		...saves.map((row) => ({
			action: "save" as const,
			at: when(row.createdAt),
			id: String(row.entryId),
			type: "entry" as const,
		})),
		...views.map((row) => ({
			action: "view" as const,
			at: when(row.createdAt),
			id: String(row.entryId),
			type: "entry" as const,
		})),
		...liked.map((row) => ({
			action: "like" as const,
			at: when(row.updatedAt),
			id: String(row._id),
			type: "post" as const,
		})),
		...replied.flatMap(repliedSignal),
		...stored.map((row) => ({
			action: row.action as ForYouAction,
			at: when(row.createdAt),
			id: String(row.targetId),
			type: row.targetType as ForYouTargetType,
		})),
	];
}

/** Every signal of the person, with the features of its card. */
export async function collectSignals(input: {
	browser: SignalRef[];
	picks: PickRef[];
	userId?: string;
}): Promise<{ saved: Set<string>; signals: ForYouSignal[] }> {
	const account = input.userId ? await accountSignals(input.userId) : [];
	const refs = [...input.browser, ...account];
	const entryPicks = input.picks.filter((pick) => pick.kind !== "outlet");
	const resolved = await resolveTargets([
		...refs,
		...entryPicks.map((pick) => ({ id: pick.id, type: "entry" as const })),
	]);
	const signals: ForYouSignal[] = [];
	for (const pick of input.picks) {
		const outlet = pick.kind === "outlet";
		const key = `${outlet ? "outlet" : "entry"}:${pick.id}`;
		const found = outlet ? undefined : resolved.get(key);
		signals.push({
			action: "pick",
			// Picks do not fade; the date only orders them.
			at: new Date(0),
			features:
				found?.features ??
				(outlet
					? featuresOf({ brand: pick.id })
					: featuresOf({ categories: pick.categories, kind: pick.kind })),
			label: pick.name,
			outlet,
			target: key,
		});
	}
	for (const ref of refs) {
		const target = `${ref.type}:${ref.id}`;
		const found = resolved.get(target);
		// A card that is gone still counts as a no; anything else needs its features.
		if (!found && ref.action !== "not-interested") {
			continue;
		}
		signals.push({
			action: ref.action,
			at: ref.at,
			features: found?.features ?? [],
			label: found?.label ?? "",
			target,
			type: ref.type,
		});
	}
	const saved = new Set(
		account
			.filter((ref) => ref.action === "save")
			.map((ref) => `entry:${ref.id}`)
	);
	return { saved, signals };
}

type Candidate = ForYouCandidate<Row>;

function escapeRegex(text: string) {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Catalog entries in the person's categories, makers and tags, plus popular ones. */
async function entryCandidates(signals: ForYouSignal[], now: Date) {
	const { Entry } = await import("@updatenight/db");
	const profile = buildProfile(signals, now);
	const categories = topFeatures(profile, "cat", 6);
	const brands = topFeatures(profile, "brand", 8).filter(isObjectId);
	const tags = topFeatures(profile, "tag", 6);
	const base = { status: "published", kind: { $ne: "component" } };
	const matches: Record<string, unknown>[] = [
		...(categories.length > 0 ? [{ categories: { $in: categories } }] : []),
		...(brands.length > 0 ? [{ brandId: { $in: brands } }] : []),
		...(tags.length > 0
			? [
					{
						tags: {
							$in: tags.map((tag) => new RegExp(`^${escapeRegex(tag)}$`, "i")),
						},
					},
				]
			: []),
	];
	const [fitting, popular] = await Promise.all([
		matches.length > 0
			? (Entry.find({ ...base, $or: matches })
					.sort({ "github.stars": -1 })
					.limit(160)
					.select(FEED_ENTRY_FIELDS)
					.lean() as Promise<Row[]>)
			: Promise.resolve([] as Row[]),
		Entry.find({ ...base, ogImage: { $exists: true, $ne: "" } })
			.sort({ featured: -1, "github.stars": -1 })
			.limit(60)
			.select(FEED_ENTRY_FIELDS)
			.lean() as Promise<Row[]>,
	]);
	return [...fitting, ...popular].map((row): Candidate => {
		const rowCategories = (row.categories as string[] | undefined) ?? [];
		const github = row.github as { stars?: number } | undefined;
		return {
			fallbackReason: rowCategories[0]
				? `Popular in ${rowCategories[0]}`
				: "Popular right now",
			features: featuresOf({
				brand: row.brandId,
				categories: rowCategories,
				kind: row.kind,
				tags: row.tags as unknown[],
			}),
			freshness: 0,
			key: `entry:${String(row._id)}`,
			payload: row,
			popularity: Math.min(
				1,
				starsPopularity(github?.stars) + (row.featured ? 0.15 : 0)
			),
			type: "entry",
		};
	});
}

/** The news of the last two weeks, tied to the catalog by its related entries. */
async function newsCandidates(now: Date) {
	const { News } = await import("@updatenight/db");
	const stories = (await News.find({
		status: "published",
		postedAt: { $gte: new Date(now.getTime() - NEWS_DAYS * DAY_MS) },
	})
		.sort({ postedAt: -1 })
		.limit(200)
		.select(`${NEWS_LIST_FIELDS} brandId relatedEntries`)
		.lean()) as Row[];
	const related = await entryFacts(
		stories.flatMap((story) => (story.relatedEntries as unknown[]) ?? [])
	);
	return stories.map(
		(story): Candidate => ({
			fallbackReason: "New in the news",
			features: newsFeatures(story, related),
			freshness: freshness(story.postedAt, now, 36),
			key: `news:${String(story._id)}`,
			payload: story,
			popularity: story.image ? 0.35 : 0.2,
			type: "news",
		})
	);
}

/** Recent community posts, not the person's own. */
async function postCandidates(now: Date, userId?: string) {
	const { CommunityPost } = await import("@updatenight/db");
	const posts = await CommunityPost.find({ ...LISTED, ...THREAD_STARTS })
		.sort({ createdAt: -1 })
		.limit(120)
		.lean<CommunityPostRecord[]>();
	return posts
		.filter((post) => post.authorId !== userId)
		.map(
			(post): ForYouCandidate<Row> => ({
				fallbackReason: "Popular with builders",
				features: postFeatures(post),
				freshness: freshness(post.createdAt, now, 72),
				key: `post:${post._id.toString()}`,
				payload: post as unknown as Row,
				popularity: postPopularity(post.likedBy.length, post.replyCount ?? 0),
				type: "post",
			})
		);
}

export type ForYouItem =
	| { entry: Row; kind: "entry"; reason: string }
	| { kind: "news"; reason: string; story: Row }
	| { kind: "post"; post: ReturnType<typeof publicPost>; reason: string };

export interface ForYouAnswer {
	items: ForYouItem[];
	/** How many things the person did that shaped it. */
	learned: number;
	limit: number;
	more: boolean;
}

/** One page of For you for a person. */
export async function forYouPage(input: {
	browser: SignalRef[];
	exclude: string[];
	limit: number;
	now?: Date;
	picks: PickRef[];
	userId?: string;
}): Promise<ForYouAnswer> {
	const now = input.now ?? new Date();
	const { saved, signals } = await collectSignals(input);
	const [entries, news, posts] = await Promise.all([
		entryCandidates(signals, now),
		newsCandidates(now),
		postCandidates(now, input.userId),
	]);
	const exclude = new Set([
		...input.exclude,
		...saved,
		...input.picks.map(
			(pick) => `${pick.kind === "outlet" ? "outlet" : "entry"}:${pick.id}`
		),
	]);
	const { rows } = rankForYou(signals, [...entries, ...news, ...posts], {
		exclude,
		limit: input.limit,
		now,
	});
	const entryRows = rows
		.filter((row) => row.type === "entry")
		.map((row): Linked => row.payload);
	const storyRows = rows
		.filter((row) => row.type === "news")
		.map((row): Linked => {
			const { relatedEntries: _related, ...story } = row.payload;
			return story;
		});
	const [makers, stories] = await Promise.all([
		entryBrandsOf(entryRows),
		withOutlets(storyRows),
	]);
	const branded = new Map<string, Row>(
		withEntryBrandsFrom(entryRows, makers).map((entry) => [
			String(entry._id),
			entry,
		])
	);
	const outlined = new Map(
		stories.map((story) => {
			const row = story as Row;
			return [String(row._id), row] as const;
		})
	);
	const items = rows.map((row): ForYouItem => {
		const id = row.key.slice(row.key.indexOf(":") + 1);
		if (row.type === "entry") {
			return {
				entry: branded.get(id) ?? row.payload,
				kind: "entry",
				reason: row.reason,
			};
		}
		if (row.type === "news") {
			return {
				kind: "news",
				reason: row.reason,
				story: outlined.get(id) ?? row.payload,
			};
		}
		return {
			kind: "post",
			post: publicPost(
				row.payload as unknown as CommunityPostRecord,
				input.userId
			),
			reason: row.reason,
		};
	});
	return {
		items,
		learned: signals.length,
		limit: input.limit,
		more: rows.length === input.limit,
	};
}
