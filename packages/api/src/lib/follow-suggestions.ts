import type {
	FollowSuggestion,
	FollowTargetKind,
	FollowTopicKind,
} from "@updatenight/types";
import {
	categoryFromName,
	categoryFromSlug,
} from "@updatenight/types/landings";
import { LISTED } from "../routes/community-visibility.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { connectedDb } from "./connected-db.ts";
import { type StoredFollow, topicOf } from "./follow-topics.ts";
import { followedTargets } from "./follows.ts";

/**
 * What to follow: the people, publishers and topics with the most followers,
 * then the ones with the most that came out lately. All of it is counted from
 * what is on Update Night; with nothing to count the list is empty.
 */

const DAY_MS = 86_400_000;
/** How far back a post, an entry or a story counts. */
const ACTIVE_DAYS = 30;
/** The best of each count that are looked up, past the ones left out. */
const POOL = 30;
/** Most rows of a suggestion list. */
export const SUGGESTIONS = 6;

/** What counts for something to follow, by target id. */
export type Standing = Map<string, { active: number; followers: number }>;

interface Count {
	_id: unknown;
	count: number;
}

/** Follower counts and activity of one kind, put together. */
export function standingOf(followers: Count[], active: Count[]): Standing {
	const out: Standing = new Map();
	const rowOf = (id: unknown) => {
		const key = String(id);
		const row = out.get(key) ?? { active: 0, followers: 0 };
		out.set(key, row);
		return row;
	};
	for (const row of followers) {
		rowOf(row._id).followers += row.count;
	}
	for (const row of active) {
		rowOf(row._id).active += row.count;
	}
	return out;
}

/** The ids of a kind, best first: followers, then activity. */
export function rankTargets(standing: Standing, left: Set<string>): string[] {
	return [...standing]
		.filter(([id]) => !left.has(id))
		.toSorted(
			([idA, a], [idB, b]) =>
				b.followers - a.followers ||
				b.active - a.active ||
				idA.localeCompare(idB)
		)
		.map(([id]) => id);
}

/** One of each list in turn, and the rest of the longer ones at the end. */
export function takeTurns<T>(lists: T[][], limit: number): T[] {
	const out: T[] = [];
	const longest = Math.max(0, ...lists.map((list) => list.length));
	for (let at = 0; at < longest; at++) {
		out.push(...lists.flatMap((list) => list.slice(at, at + 1)));
	}
	return out.slice(0, limit);
}

/** The teams a person is in: they own the publishers of those. */
async function teamsOf(userId: string): Promise<Set<string>> {
	const { client } = await connectedDb();
	const members = await client
		.db()
		.collection("member")
		.find<{ organizationId: unknown }>({ userId })
		.toArray();
	return new Set(members.map((member) => String(member.organizationId)));
}

const countBy = (field: string, limit: number) => [
	{ $group: { _id: `$${field}`, count: { $sum: 1 } } },
	{ $sort: { count: -1, _id: 1 } as Record<string, 1 | -1> },
	{ $limit: limit },
];

/** The best topics of one kind that are not followed yet. */
function bestTopics(
	kind: FollowTopicKind,
	standing: Standing,
	follows: readonly StoredFollow[]
): FollowSuggestion[] {
	const left = new Set(
		follows
			.filter((follow) => follow.targetKind === kind)
			.map((follow) => follow.targetId)
	);
	return rankTargets(standing, left)
		.slice(0, SUGGESTIONS)
		.flatMap((id) => {
			const topic = topicOf(kind, id);
			const followers = standing.get(id)?.followers ?? 0;
			return topic ? [{ ...topic, followers, summary: "" }] : [];
		});
}

/** Tags and categories a person does not follow yet, one of each in turn. */
async function topicSuggestions(
	follows: readonly StoredFollow[],
	since: Record<string, Date>
): Promise<FollowSuggestion[]> {
	const { Entry, Follow, News } = await connectedDb();
	const pool = POOL + follows.length;
	const followersOf = (targetKind: FollowTopicKind) =>
		Follow.aggregate<Count>([
			{ $match: { targetKind } },
			...countBy("targetId", pool),
		]);
	const entriesBy = (field: "categories" | "tags") =>
		Entry.aggregate<Count>([
			{
				$match: {
					kind: { $ne: "component" },
					publishedAt: since,
					status: "published",
				},
			},
			{ $unwind: `$${field}` },
			...countBy(field, pool),
		]);
	const [tagFollowers, categoryFollowers, tags, categories, newsTopics] =
		await Promise.all([
			followersOf("tag"),
			followersOf("category"),
			entriesBy("tags"),
			entriesBy("categories"),
			News.aggregate<Count>([
				{ $match: { postedAt: since, status: "published" } },
				{ $unwind: "$topics" },
				...countBy("topics", pool),
			]),
		]);
	// A tag with the name of a category would be the same advice twice.
	const ownTags = ({ _id }: Count) => categoryFromSlug(String(_id)) === null;
	const bySlug = categories.flatMap(({ _id, count }) => {
		const category = categoryFromName(String(_id));
		return category ? [{ _id: category.slug, count }] : [];
	});
	return takeTurns(
		[
			bestTopics(
				"tag",
				standingOf(
					tagFollowers.filter(ownTags),
					[...tags, ...newsTopics].filter(ownTags)
				),
				follows
			),
			bestTopics("category", standingOf(categoryFollowers, bySlug), follows),
		],
		SUGGESTIONS
	);
}

/** What a person does not follow yet, best first. */
export async function followSuggestions(
	userId: string,
	limit = SUGGESTIONS,
	now = new Date()
): Promise<FollowSuggestion[]> {
	const { Brand, BuilderProfile, CommunityPost, Entry, Follow, News } =
		await connectedDb();
	const since = { $gte: new Date(now.getTime() - ACTIVE_DAYS * DAY_MS) };
	const [follows, teams] = await Promise.all([
		followedTargets(userId),
		teamsOf(userId),
	]);
	const left = new Set([userId, ...follows.map((follow) => follow.targetId)]);
	const pool = POOL + left.size;
	const followersOf = (targetKind: FollowTargetKind) =>
		Follow.aggregate<Count>([
			{ $match: { targetKind } },
			...countBy("targetId", pool),
		]);
	const [topics, personFollowers, publisherFollowers, posts, entries, stories] =
		await Promise.all([
			topicSuggestions(follows, since),
			followersOf("person"),
			followersOf("publisher"),
			CommunityPost.aggregate<Count>([
				{ $match: { ...LISTED, ...THREAD_STARTS, createdAt: since } },
				...countBy("authorId", pool),
			]),
			Entry.aggregate<Count>([
				{
					$match: {
						brandId: { $ne: null },
						kind: { $ne: "component" },
						publishedAt: since,
						status: "published",
					},
				},
				...countBy("brandId", pool),
			]),
			News.aggregate<Count>([
				{
					$match: {
						brandId: { $ne: null },
						postedAt: since,
						status: "published",
					},
				},
				...countBy("brandId", pool),
			]),
		]);
	const people = standingOf(personFollowers, posts);
	const publishers = standingOf(publisherFollowers, [...entries, ...stories]);
	const personIds = rankTargets(people, left).slice(0, POOL);
	const publisherIds = rankTargets(publishers, left).slice(0, POOL);
	const [profiles, brands] = await Promise.all([
		BuilderProfile.find({ isPublic: true, userId: { $in: personIds } })
			.select("userId handle displayName headline")
			.lean() as unknown as Promise<
			{
				displayName: string;
				handle: string;
				headline?: string;
				userId: string;
			}[]
		>,
		Brand.find({ _id: { $in: publisherIds } })
			.select("_id slug name description logo orgId")
			.lean() as unknown as Promise<
			{
				_id: unknown;
				description?: string;
				logo?: string;
				name: string;
				orgId?: string;
				slug: string;
			}[]
		>,
	]);
	const personOf = new Map(profiles.map((row) => [row.userId, row]));
	const brandOf = new Map(brands.map((row) => [String(row._id), row]));
	const toPeople = personIds.flatMap((id): FollowSuggestion[] => {
		const row = personOf.get(id);
		return row
			? [
					{
						followers: people.get(id)?.followers ?? 0,
						key: row.handle,
						kind: "person",
						name: row.displayName,
						summary: row.headline ?? "",
					},
				]
			: [];
	});
	const toPublishers = publisherIds.flatMap((id): FollowSuggestion[] => {
		const row = brandOf.get(id);
		return row && !(row.orgId && teams.has(row.orgId))
			? [
					{
						followers: publishers.get(id)?.followers ?? 0,
						key: row.slug,
						kind: "publisher",
						...(row.logo ? { logo: row.logo } : {}),
						name: row.name,
						summary: row.description ?? "",
					},
				]
			: [];
	});
	return takeTurns([toPeople, toPublishers, topics], limit);
}
