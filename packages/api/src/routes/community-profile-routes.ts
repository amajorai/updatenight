import { zValidator } from "@hono/zod-validator";
import type {
	BuilderProfileRecord,
	CommunityPostRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { Hono } from "hono";
import { publicProfileInputSchema } from "../lib/community-schemas.ts";
import { profileReplies, THREAD_STARTS } from "../lib/community-threads.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import {
	publicPost,
	publicProfile,
	publicProject,
} from "./community-public-shapes.ts";
import { LISTED } from "./community-visibility.ts";

// Own profile and public people pages. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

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
		profile: profile ? publicProfile(profile) : null,
		projects: projects.map(publicProject),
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
			return c.json(publicProfile(profile));
		} catch (error) {
			if (isDuplicateKeyError(error)) {
				return c.json({ error: "That handle is already taken." }, 409);
			}
			throw error;
		}
	}
);

/** The latest replies a profile shows, each under what it answers. */
const PROFILE_REPLIES = 10;

community.get("/people/:handle", async (c) => {
	const handle = c.req.param("handle").toLowerCase();
	const { BuilderProfile, CommunityPost, ShowcaseProject } = await import(
		"@updatenight/db"
	);
	const profile = await BuilderProfile.findOne({
		handle,
		isPublic: true,
	}).lean<BuilderProfileRecord | null>();
	if (!profile) {
		return c.json({ error: "Profile not found." }, 404);
	}
	const viewerId = c.get("user")?.id;
	const [projects, posts, replies] = await Promise.all([
		ShowcaseProject.find({
			ownerId: profile.userId,
			...LISTED,
		})
			.sort({ createdAt: -1 })
			.limit(24)
			.lean<ShowcaseProjectRecord[]>(),
		CommunityPost.find({
			authorId: profile.userId,
			...LISTED,
			...THREAD_STARTS,
		})
			.sort({ createdAt: -1 })
			.limit(6)
			.lean<CommunityPostRecord[]>(),
		profileReplies(profile.userId, PROFILE_REPLIES, viewerId),
	]);
	return c.json({
		profile: publicProfile(profile),
		projects: projects.map(publicProject),
		posts: posts.map((post) => publicPost(post, viewerId)),
		replies,
	});
});

export { community as communityProfileRoutes };
