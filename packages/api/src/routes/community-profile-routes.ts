import { zValidator } from "@hono/zod-validator";
import type {
	BuilderProfileRecord,
	CommunityPostRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { articlesAmong } from "../lib/articles.ts";
import { publicProfileInputSchema } from "../lib/community-schemas.ts";
import {
	profileReplies,
	underWhatTheyAnswer,
} from "../lib/community-threads.ts";
import { handlesLeftBehind, takeOverHandle } from "../lib/earlier-handles.ts";
import { heldPostsOf } from "../lib/held-posts.ts";
import {
	NEWEST_WORK,
	personSeenBy,
	WORK_PAGE,
	workOf,
} from "../lib/person-work.ts";
import { postingStreak } from "../lib/posting-streak.ts";
import { reportedPostIds } from "../lib/reported-posts.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicProjects } from "./community-project-verified.ts";
import {
	type PublicPost,
	publicPost,
	publicProfile,
} from "./community-public-shapes.ts";

/** The handle our own events are listed under. Nobody else can take it. */
const HOUSE_HANDLE = "updatenight";

// Own profile and public people pages. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

/** A profile as its owner sees it: also their choice for the world map. */
function ownProfile(profile: BuilderProfileRecord) {
	return {
		...publicProfile(profile),
		mapPlace: profile.mapPlace ?? "",
		onMap: profile.onMap === true,
	};
}

community.get("/profile/self", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const { BuilderProfile, ShowcaseProject } = await import("@updatenight/db");
	const [profile, projects] = await Promise.all([
		BuilderProfile.findOne({
			userId: user.id,
		}).lean<BuilderProfileRecord | null>(),
		ShowcaseProject.find({ ownerId: user.id })
			.sort({ createdAt: -1 })
			.lean<ShowcaseProjectRecord[]>(),
	]);
	return c.json({
		profile: profile ? ownProfile(profile) : null,
		projects: await publicProjects(projects),
	});
});

community.put(
	"/profile/self",
	requireUserMiddleware(),
	zValidator("json", publicProfileInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}

		const { BuildEvent, BuilderProfile, CommunityPost, ShowcaseProject } =
			await import("@updatenight/db");
		const { websiteUrl, ...input } = c.req.valid("json");
		const handleOwner = await BuilderProfile.findOne({
			handle: input.handle,
			userId: { $ne: user.id },
		}).select("_id");
		if (handleOwner) {
			return c.json({ error: "That handle is already taken." }, 409);
		}
		const before = await BuilderProfile.findOne({ userId: user.id })
			.select("handle earlierHandles")
			.lean<BuilderProfileRecord | null>();
		if (input.handle === HOUSE_HANDLE && before?.handle !== HOUSE_HANDLE) {
			return c.json({ error: "That handle is already taken." }, 409);
		}
		if (!input.isPublic) {
			await Promise.all([
				CommunityPost.updateMany(
					{ authorId: user.id },
					{ $set: { ownerPublic: false } }
				),
				ShowcaseProject.updateMany(
					{ ownerId: user.id },
					{ $set: { ownerPublic: false } }
				),
				BuildEvent.updateMany(
					{ organizerId: user.id },
					{ $set: { ownerPublic: false } }
				),
			]);
		}
		try {
			const profile = await BuilderProfile.findOneAndUpdate(
				{ userId: user.id },
				{
					$set: {
						...input,
						...(websiteUrl ? { websiteUrl } : {}),
						earlierHandles: handlesLeftBehind(before, input.handle),
					},
					...(websiteUrl === "" ? { $unset: { websiteUrl: 1 } } : {}),
					$setOnInsert: { userId: user.id },
				},
				{
					new: true,
					upsert: true,
					runValidators: true,
					setDefaultsOnInsert: true,
				}
			).lean<BuilderProfileRecord | null>();
			if (!profile) {
				return c.json({ error: "Could not save profile." }, 500);
			}

			await Promise.all([
				takeOverHandle(profile),
				CommunityPost.updateMany(
					{ authorId: user.id },
					{
						$set: {
							authorHandle: profile.handle,
							authorName: profile.displayName,
							ownerPublic: profile.isPublic,
						},
					}
				),
				ShowcaseProject.updateMany(
					{ ownerId: user.id },
					{
						$set: {
							ownerHandle: profile.handle,
							ownerName: profile.displayName,
							ownerPublic: profile.isPublic,
						},
					}
				),
				BuildEvent.updateMany(
					{ organizerId: user.id },
					{
						$set: {
							organizerHandle: profile.handle,
							organizerName: profile.displayName,
							ownerPublic: profile.isPublic,
						},
					}
				),
			]);
			return c.json(ownProfile(profile));
		} catch (error) {
			if (isDuplicateKeyError(error)) {
				return c.json({ error: "That handle is already taken." }, 409);
			}
			throw error;
		}
	}
);

/** Two lists of a person's work as one, newest first. */
function merged<T>(
	shown: T[],
	held: T[],
	postOf: (item: T) => PublicPost
): T[] {
	const at = (item: T) => new Date(postOf(item).createdAt).getTime();
	return held.length > 0
		? [...shown, ...held].sort((a, b) => at(b) - at(a))
		: shown;
}

/**
 * The author's own posts that wait for review, by tab. They come on top of
 * how many a tab shows, so an older one is never left out.
 */
async function heldWork(userId: string, hiddenIds: string[]) {
	const held = await heldPostsOf(userId);
	const isReply = (post: { type: string }) => post.type === "reply";
	const posts = held
		.filter((post) => !isReply(post))
		.map((post) => publicPost(post, userId));
	return {
		articles: posts.filter((post) => post.article),
		posts,
		replies: await underWhatTheyAnswer(held.filter(isReply), userId, hiddenIds),
	};
}

const NOTHING_HELD: Awaited<ReturnType<typeof heldWork>> = {
	articles: [],
	posts: [],
	replies: [],
};

/** The account picture of a profile's owner, null when there is none. */
async function profileImage(userId: string): Promise<string | null> {
	if (!isObjectId(userId)) {
		return null;
	}
	const { User } = await import("@updatenight/db");
	const user = await User.findById(userId)
		.select("image")
		.lean<{ image?: string | null } | null>();
	return user?.image || null;
}

/**
 * A person's page, also at a handle they had before: `profile.handle` then
 * differs from the one asked for. Everyone sees a public profile and its
 * listed work. The owner also sees their own page while it is hidden, with
 * all their published work and their posts that wait for review, marked as
 * held. Each tab starts here; community-person-routes.ts has the rest.
 */
community.get("/people/:handle", async (c) => {
	const viewerId = c.get("user")?.id;
	const { CommunityPost, ShowcaseProject } = await import("@updatenight/db");
	const person = await personSeenBy(c.req.param("handle"), viewerId);
	if (!person) {
		return c.json({ error: "Profile not found." }, 404);
	}
	const { own, profile } = person;
	// What the viewer reported stays away here too, as in the feed.
	const hiddenIds = await reportedPostIds(viewerId);
	const work = workOf(profile.userId, own, hiddenIds);
	const [projects, posts, replies, articles, counts, image, streak, held] =
		await Promise.all([
			ShowcaseProject.find(work.projects)
				.sort(NEWEST_WORK)
				.limit(WORK_PAGE.projects)
				.lean<ShowcaseProjectRecord[]>(),
			CommunityPost.find(work.posts)
				.sort(NEWEST_WORK)
				.limit(WORK_PAGE.posts)
				.lean<CommunityPostRecord[]>(),
			profileReplies(profile.userId, WORK_PAGE.replies, viewerId, hiddenIds),
			articlesAmong(work.posts, WORK_PAGE.articles, viewerId),
			Promise.all([
				ShowcaseProject.countDocuments(work.projects),
				CommunityPost.countDocuments(work.posts),
				CommunityPost.countDocuments(work.replies),
			]),
			profileImage(profile.userId),
			postingStreak(workOf(profile.userId, own).posts),
			own ? heldWork(profile.userId, hiddenIds) : NOTHING_HELD,
		]);
	if (own) {
		c.header("Cache-Control", "private, no-store");
	}
	return c.json({
		articles: merged(articles.items, held.articles, (post) => post),
		counts: {
			articles: articles.total + held.articles.length,
			posts: (counts[1] ?? posts.length) + held.posts.length,
			projects: counts[0] ?? projects.length,
			replies: (counts[2] ?? replies.length) + held.replies.length,
		},
		image,
		own,
		profile: own ? ownProfile(profile) : publicProfile(profile),
		projects: await publicProjects(projects),
		posts: merged(
			posts.map((post) => publicPost(post, viewerId)),
			held.posts,
			(post) => post
		),
		replies: merged(replies, held.replies, ({ reply }) => reply),
		streak,
	});
});

export { community as communityProfileRoutes };
