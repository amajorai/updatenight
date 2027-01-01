import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import {
	type FollowListItem,
	type FollowListResult,
	type FollowStats,
	type FollowStatsRange,
	type FollowStatsTopItem,
	type FollowTargetKind,
	isFollowTopicKind,
} from "@updatenight/types";
import { connectedDb } from "./connected-db.ts";
import {
	chartDates,
	earliestDay,
	followChanges,
	followStatsDays,
} from "./follow-series.ts";
import {
	findTopicTarget,
	type StoredFollow,
	topicItems,
} from "./follow-topics.ts";
import {
	firstViewDay,
	STATS_KINDS,
	STATS_TIME_ZONE,
	statsDayOf,
	statsWindow,
	type ViewScope,
	viewStats,
} from "./view-stats.ts";

/**
 * Follows of people, publishers and topics (follow-topics.ts), and the stats
 * owners see. A person is followed by their profile's user id, a publisher by
 * its brand id, and a topic by its key. Views
 * come from the page view counters of the admin Stats page (view-stats.ts):
 * the views of a person's posts, and of a publisher's entries and stories.
 */

/** A person, publisher or topic that exists and may be followed. */
export interface FollowTarget {
	/** The brand id of a publisher; null for the others. */
	brandId: unknown;
	/** The handle of a person, a slug, or a tag. */
	key: string;
	kind: FollowTargetKind;
	name: string;
	/** The team that claimed a publisher; its members own it. */
	orgId: string | null;
	/** The user whose profile this is; null for the others. */
	ownerUserId: string | null;
	targetId: string;
}

/** How many rows a followers or following page lists. */
export const FOLLOW_PAGE_SIZE = 30;
/** A following list is read whole, up to this many follows. */
const FOLLOWING_CAP = 1000;

interface ProfileRow {
	displayName: string;
	handle: string;
	headline?: string;
	userId: string;
}

interface BrandRow {
	_id: unknown;
	description?: string;
	logo?: string;
	name: string;
	orgId?: string;
	slug: string;
}

const personTarget = (profile: ProfileRow): FollowTarget => ({
	brandId: null,
	key: profile.handle,
	kind: "person",
	name: profile.displayName,
	orgId: null,
	ownerUserId: profile.userId,
	targetId: profile.userId,
});

/**
 * A public person by handle. When nobody has the handle now, the one that had
 * it before, as on the person's page (earlier-handles.ts).
 */
async function findPerson(handle: string): Promise<FollowTarget | null> {
	const { BuilderProfile } = await connectedDb();
	const find = async (by: { earlierHandles: string } | { handle: string }) =>
		(await BuilderProfile.findOne({ ...by, isPublic: true })
			.select("userId handle displayName")
			.lean()) as ProfileRow | null;
	const profile =
		(await find({ handle })) ?? (await find({ earlierHandles: handle }));
	return profile ? personTarget(profile) : null;
}

/** A public person by handle, a publisher by slug or a topic, or null. */
export async function findFollowTarget(
	kind: FollowTargetKind,
	key: string
): Promise<FollowTarget | null> {
	if (kind === "person") {
		return await findPerson(key.toLowerCase());
	}
	if (isFollowTopicKind(kind)) {
		return await findTopicTarget(kind, key);
	}
	const { Brand } = await connectedDb();
	const brand = (await Brand.findOne({ slug: key })
		.select("_id slug name orgId")
		.lean()) as BrandRow | null;
	return brand
		? {
				brandId: brand._id,
				key: brand.slug,
				kind,
				name: brand.name,
				orgId: brand.orgId ?? null,
				ownerUserId: null,
				targetId: String(brand._id),
			}
		: null;
}

/** The signed-in user's own profile, public or not; null when they have none. */
export async function findOwnPerson(
	userId: string
): Promise<FollowTarget | null> {
	const { BuilderProfile } = await connectedDb();
	const profile = (await BuilderProfile.findOne({ userId })
		.select("userId handle displayName")
		.lean()) as ProfileRow | null;
	return profile ? personTarget(profile) : null;
}

const targetFilter = (target: FollowTarget) => ({
	targetKind: target.kind,
	targetId: target.targetId,
});

export async function countFollowers(target: FollowTarget): Promise<number> {
	const { Follow } = await connectedDb();
	return await Follow.countDocuments(targetFilter(target));
}

export async function isFollowing(
	target: FollowTarget,
	userId: string
): Promise<boolean> {
	const { Follow } = await connectedDb();
	return Boolean(
		await Follow.exists({ ...targetFilter(target), followerId: userId })
	);
}

async function bumpDay(
	target: FollowTarget,
	field: "follows" | "unfollows",
	now: Date
) {
	if (isFollowTopicKind(target.kind)) {
		// Nobody owns a topic, so nobody reads its stats.
		return;
	}
	const { FollowDay } = await connectedDb();
	const filter = { ...targetFilter(target), day: statsDayOf(now.getTime()) };
	const update = { $inc: { [field]: 1 } };
	try {
		await FollowDay.updateOne(filter, update, { upsert: true });
	} catch (error) {
		// Two first counts of a day raced on the upsert; the record exists now.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		await FollowDay.updateOne(filter, update);
	}
}

/** Follows the target. True when this is a new follow. */
export async function followTarget(
	target: FollowTarget,
	userId: string,
	now: Date = new Date()
): Promise<boolean> {
	const { Follow } = await connectedDb();
	try {
		const result = await Follow.updateOne(
			{ ...targetFilter(target), followerId: userId },
			{ $setOnInsert: { createdAt: now } },
			{ timestamps: false, upsert: true }
		);
		if (!result.upsertedCount) {
			return false;
		}
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
	await bumpDay(target, "follows", now);
	return true;
}

/** Stops following the target. True when there was a follow to remove. */
export async function unfollowTarget(
	target: FollowTarget,
	userId: string,
	now: Date = new Date()
): Promise<boolean> {
	const { Follow } = await connectedDb();
	const result = await Follow.deleteOne({
		...targetFilter(target),
		followerId: userId,
	});
	if (!result.deletedCount) {
		return false;
	}
	await bumpDay(target, "unfollows", now);
	return true;
}

const pageOf = (page: number) => Math.max(1, Math.floor(page) || 1);

/**
 * The followers of a target with a public profile, newest first. The rest
 * are only counted (`hidden`): their names are not public.
 */
export async function listFollowers(
	target: FollowTarget,
	page = 1
): Promise<FollowListResult> {
	const { BuilderProfile, Follow } = await connectedDb();
	const at = pageOf(page);
	const [rows, all] = await Promise.all([
		Follow.aggregate([
			{ $match: targetFilter(target) },
			{ $sort: { createdAt: -1, _id: -1 } },
			{
				$lookup: {
					from: BuilderProfile.collection.name,
					localField: "followerId",
					foreignField: "userId",
					pipeline: [
						{ $match: { isPublic: true } },
						{ $project: { _id: 0, displayName: 1, handle: 1, headline: 1 } },
					],
					as: "profile",
				},
			},
			{ $unwind: "$profile" },
			{
				$facet: {
					items: [
						{ $skip: (at - 1) * FOLLOW_PAGE_SIZE },
						{ $limit: FOLLOW_PAGE_SIZE },
					],
					total: [{ $count: "count" }],
				},
			},
		]) as Promise<
			{
				items: { createdAt: Date; profile: ProfileRow }[];
				total: { count: number }[];
			}[]
		>,
		countFollowers(target),
	]);
	const items = rows[0]?.items ?? [];
	const total = rows[0]?.total[0]?.count ?? 0;
	return {
		hidden: Math.max(0, all - total),
		items: items.map(({ createdAt, profile }) => ({
			key: profile.handle,
			kind: "person",
			name: profile.displayName,
			since: new Date(createdAt).toISOString(),
			summary: profile.headline ?? "",
		})),
		key: target.key,
		limit: FOLLOW_PAGE_SIZE,
		name: target.name,
		page: at,
		total,
	};
}

/** Everything a user follows as it is stored, newest first. */
export async function followedTargets(userId: string) {
	const { Follow } = await connectedDb();
	return (await Follow.find({ followerId: userId })
		.sort({ createdAt: -1, _id: -1 })
		.limit(FOLLOWING_CAP)
		.select("targetKind targetId createdAt")
		.lean()) as unknown as StoredFollow[];
}

/**
 * What a user follows that still has a public page, newest first: people and
 * publishers in `items`, topics apart.
 */
async function followedBy(
	userId: string
): Promise<{ items: FollowListItem[]; topics: FollowListItem[] }> {
	const { Brand, BuilderProfile } = await connectedDb();
	const follows = await followedTargets(userId);
	const ids = (kind: FollowTargetKind) =>
		follows.filter((f) => f.targetKind === kind).map((f) => f.targetId);
	const [profiles, brands] = await Promise.all([
		BuilderProfile.find({ userId: { $in: ids("person") }, isPublic: true })
			.select("userId handle displayName headline")
			.lean() as unknown as Promise<ProfileRow[]>,
		Brand.find({ _id: { $in: ids("publisher") } })
			.select("_id slug name description logo")
			.lean() as unknown as Promise<BrandRow[]>,
	]);
	const people = new Map(profiles.map((p) => [p.userId, p]));
	const publishers = new Map(brands.map((b) => [String(b._id), b]));
	const items = follows.flatMap((follow): FollowListItem[] => {
		const since = new Date(follow.createdAt).toISOString();
		if (follow.targetKind === "person") {
			const person = people.get(follow.targetId);
			return person
				? [
						{
							key: person.handle,
							kind: "person",
							name: person.displayName,
							since,
							summary: person.headline ?? "",
						},
					]
				: [];
		}
		const brand = publishers.get(follow.targetId);
		return brand
			? [
					{
						key: brand.slug,
						kind: "publisher",
						...(brand.logo ? { logo: brand.logo } : {}),
						name: brand.name,
						since,
						summary: brand.description ?? "",
					},
				]
			: [];
	});
	return { items, topics: topicItems(follows) };
}

const NOTHING = { items: [], topics: [] };

/** One page of what a person follows; the first one has the topics too. */
export async function listFollowing(
	target: FollowTarget,
	page = 1
): Promise<FollowListResult> {
	const { items: all, topics } = target.ownerUserId
		? await followedBy(target.ownerUserId)
		: NOTHING;
	const at = pageOf(page);
	return {
		hidden: 0,
		items: all.slice((at - 1) * FOLLOW_PAGE_SIZE, at * FOLLOW_PAGE_SIZE),
		key: target.key,
		limit: FOLLOW_PAGE_SIZE,
		name: target.name,
		page: at,
		...(at === 1 && topics.length > 0 ? { topics } : {}),
		total: all.length,
	};
}

/** How much a person follows, as their list shows it. */
export async function countFollowing(target: FollowTarget): Promise<number> {
	const { items, topics } = target.ownerUserId
		? await followedBy(target.ownerUserId)
		: NOTHING;
	return items.length + topics.length;
}

/**
 * The pages whose views a target's owner sees: a person's posts, or a
 * publisher's entries and stories.
 */
export async function viewScopeOf(target: FollowTarget): Promise<ViewScope> {
	const { CommunityPost, Entry, News } = await connectedDb();
	const ids = (docs: { _id: unknown }[]) => docs.map((doc) => doc._id);
	if (target.kind === "person") {
		const posts = await CommunityPost.find({
			authorId: target.ownerUserId,
			deletedAt: null,
		})
			.select("_id")
			.lean();
		return { post: ids(posts) };
	}
	const [entries, stories] = await Promise.all([
		Entry.find({ brandId: target.brandId }).select("_id").lean(),
		News.find({ brandId: target.brandId }).select("_id").lean(),
	]);
	return { entry: ids(entries), news: ids(stories) };
}

const TOP_LIMIT = 10;

/** The stats of a target over the last `days` days, up to today. */
export async function loadFollowStats(
	target: FollowTarget,
	days: FollowStatsRange,
	now: number = Date.now()
): Promise<FollowStats> {
	const { FollowDay } = await connectedDb();
	const filter = targetFilter(target);
	const { dates } = statsWindow(days, now);
	const scope = await viewScopeOf(target);
	const [views, firstView, firstFollow, stored, followersNow] =
		await Promise.all([
			viewStats(days, now, scope),
			firstViewDay(scope, now),
			FollowDay.findOne(filter)
				.sort({ day: 1 })
				.select("day")
				.lean() as Promise<{
				day: string;
			} | null>,
			FollowDay.find({ ...filter, day: { $gte: dates[0] } })
				.select("day follows unfollows")
				.lean() as unknown as Promise<
				{ day: string; follows?: number; unfollows?: number }[]
			>,
			countFollowers(target),
		]);
	const shown = chartDates(dates, earliestDay(firstView, firstFollow?.day));
	const daily = followStatsDays(shown, stored, views.daily, followersNow);
	const top: FollowStatsTopItem[] = STATS_KINDS.flatMap((kind) =>
		views.top[kind].map((item) => ({
			id: item.id,
			path: item.path,
			title: item.title,
			uniqueViewers: item.uniqueViewers,
			views: item.views,
		}))
	)
		.toSorted((a, b) => b.views - a.views || b.uniqueViewers - a.uniqueViewers)
		.slice(0, TOP_LIMIT);
	return {
		daily,
		days,
		key: target.key,
		kind: target.kind,
		name: target.name,
		timeZone: STATS_TIME_ZONE,
		top,
		totals: {
			followers: followersNow,
			...followChanges(daily),
			uniqueViewers: views.totals.uniqueViewers,
			views: views.totals.views,
		},
	};
}
