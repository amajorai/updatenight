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
} from "../lib/community-threads.ts";
import { postingStreak } from "../lib/posting-streak.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicProjects } from "./community-project-verified.ts";
import { publicPost, publicProfile } from "./community-public-shapes.ts";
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
					$set: input,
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
 * A person's page. Everyone sees a public profile and its listed work. The
 * owner also sees their own page while it is hidden, with all their
 * published work (hiding a profile hides that work from everyone else).
 */
community.get("/people/:handle", async (c) => {
	const handle = c.req.param("handle").toLowerCase();
	const viewerId = c.get("user")?.id;
	const { BuilderProfile, CommunityPost, ShowcaseProject } = await import(
		"@updatenight/db"
	);
	const profile = await BuilderProfile.findOne(
		viewerId
			? { handle, $or: [{ isPublic: true }, { userId: viewerId }] }
			: { handle, isPublic: true }
	).lean<BuilderProfileRecord | null>();
	const own = Boolean(profile && viewerId && profile.userId === viewerId);
	if (!(profile && (profile.isPublic || own))) {
		return c.json({ error: "Profile not found." }, 404);
	}
	const shown = own ? { status: "published" } : LISTED;
	const projectFilter = { ownerId: profile.userId, ...shown };
	const postFilter = { authorId: profile.userId, ...shown, ...THREAD_STARTS };
	const replyFilter = {
		authorId: profile.userId,
		type: "reply",
		...OPEN_POST,
		deletedAt: null,
	};
	const [projects, posts, replies, articles, counts, image, streak] =
		await Promise.all([
			ShowcaseProject.find(projectFilter)
				.sort({ createdAt: -1 })
				.limit(PROFILE_PROJECTS)
				.lean<ShowcaseProjectRecord[]>(),
			CommunityPost.find(postFilter)
				.sort({ createdAt: -1 })
				.limit(PROFILE_POSTS)
				.lean<CommunityPostRecord[]>(),
			profileReplies(profile.userId, PROFILE_REPLIES, viewerId),
			articlesAmong(postFilter, PROFILE_ARTICLES, viewerId),
			Promise.all([
				ShowcaseProject.countDocuments(projectFilter),
				CommunityPost.countDocuments(postFilter),
				CommunityPost.countDocuments(replyFilter),
			]),
			profileImage(profile.userId),
			postingStreak(postFilter),
		]);
	if (own) {
		c.header("Cache-Control", "private, no-store");
	}
	return c.json({
		articles: articles.items,
		counts: {
			articles: articles.total,
			posts: counts[1] ?? posts.length,
			projects: counts[0] ?? projects.length,
			replies: counts[2] ?? replies.length,
		},
		image,
		own,
		profile: own ? ownProfile(profile) : publicProfile(profile),
		projects: await publicProjects(projects),
		posts: posts.map((post) => publicPost(post, viewerId)),
		replies,
		streak,
	});
});

export { community as communityProfileRoutes };
