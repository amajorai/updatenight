import type { FollowSuggestion, FollowTargetKind } from "@updatenight/types";
import { LISTED } from "../routes/community-visibility.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { connectedDb } from "./connected-db.ts";
import { followedTargets } from "./follows.ts";

/**
 * Whom to follow: the people and publishers with the most followers, then
 * the ones that put out the most lately. All of it is counted from what is on
 * Update Night; with nothing to count the list is empty.
 */

const DAY_MS = 86_400_000;
/** How far back a post, an entry or a story counts. */
const ACTIVE_DAYS = 30;
/** The best of each count that are looked up, past the ones left out. */
const POOL = 30;
/** Most rows of a suggestion list. */
export const SUGGESTIONS = 6;

/** What counts for a person or publisher, by target id. */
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

/** One of each in turn, and the rest of the longer list once one runs out. */
export function takeTurns<T>(first: T[], second: T[], limit: number): T[] {
	const out: T[] = [];
	for (let at = 0; at < Math.max(first.length, second.length); at++) {
		out.push(...first.slice(at, at + 1), ...second.slice(at, at + 1));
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

/** People and publishers a person does not follow yet, best first. */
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
	const [personFollowers, publisherFollowers, posts, entries, stories] =
		await Promise.all([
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
	return takeTurns(
		personIds.flatMap((id): FollowSuggestion[] => {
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
		}),
		publisherIds.flatMap((id): FollowSuggestion[] => {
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
		}),
		limit
	);
}
