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
	OPEN_POST,
	profileReplies,
	THREAD_STARTS,
	underWhatTheyAnswer,
} from "../lib/community-threads.ts";
import {
	handlesLeftBehind,
	profileOfHandle,
	takeOverHandle,
} from "../lib/earlier-handles.ts";
import { heldPostsOf } from "../lib/held-posts.ts";
import { postingStreak } from "../lib/posting-streak.ts";
import { notReported, reportedPostIds } from "../lib/reported-posts.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicProjects } from "./community-project-verified.ts";
import {
	type PublicPost,
	publicPost,
	publicProfile,
} from "./community-public-shapes.ts";
import { LISTED } from "./community-visibility.ts";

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
		const input = c.req.valid("json");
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
						earlierHandles: handlesLeftBehind(before, input.handle),
					},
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

/** How much of each tab a person's page shows. */
const PROFILE_PROJECTS = 24;
const PROFILE_POSTS = 20;
const PROFILE_ARTICLES = 20;
const PROFILE_REPLIES = 20;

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
 * differs from the one asked for. Everyone sees a public profile and its listed work. The
 * owner also sees their own page while it is hidden, with all their
 * published work (hiding a profile hides that work from everyone else) and
 * their posts that wait for review, marked as held.
 */
community.get("/people/:handle", async (c) => {
	const handle = c.req.param("handle").toLowerCase();
	const viewerId = c.get("user")?.id;
	const { CommunityPost, ShowcaseProject } = await import("@updatenight/db");
	const profile = await profileOfHandle(handle, viewerId);
	const own = Boolean(profile && viewerId && profile.userId === viewerId);
	if (!(profile && (profile.isPublic || own))) {
		return c.json({ error: "Profile not found." }, 404);
	}
	const shown = own ? { status: "published" } : LISTED;
	const projectFilter = { ownerId: profile.userId, ...shown };
	const postFilter = { authorId: profile.userId, ...shown, ...THREAD_STARTS };
	// What the viewer reported stays away here too, as in the feed.
	const hiddenIds = await reportedPostIds(viewerId);
	const listedPosts = { ...postFilter, ...notReported(hiddenIds) };
	const replyFilter = {
		authorId: profile.userId,
		type: "reply",
		...OPEN_POST,
		...notReported(hiddenIds),
		deletedAt: null,
	};
	const [projects, posts, replies, articles, counts, image, streak, held] =
		await Promise.all([
			ShowcaseProject.find(projectFilter)
				.sort({ createdAt: -1 })
				.limit(PROFILE_PROJECTS)
				.lean<ShowcaseProjectRecord[]>(),
			CommunityPost.find(listedPosts)
				.sort({ createdAt: -1 })
				.limit(PROFILE_POSTS)
				.lean<CommunityPostRecord[]>(),
			profileReplies(profile.userId, PROFILE_REPLIES, viewerId, hiddenIds),
			articlesAmong(listedPosts, PROFILE_ARTICLES, viewerId),
			Promise.all([
				ShowcaseProject.countDocuments(projectFilter),
				CommunityPost.countDocuments(listedPosts),
				CommunityPost.countDocuments(replyFilter),
			]),
			profileImage(profile.userId),
			postingStreak(postFilter),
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
