import { zValidator } from "@hono/zod-validator";
import type {
	BuildEventRecord,
	BuilderProfileRecord,
	CommunityPostRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import { Hono } from "hono";
import {
	commentInputSchema,
	eventInputSchema,
	eventQuerySchema,
	feedQuerySchema,
	MAX_COMMENTS_PER_POST,
	postInputSchema,
	projectInputSchema,
	projectQuerySchema,
	publicProfileInputSchema,
	talentQuerySchema,
} from "../lib/community-schemas.ts";
import {
	admitCommunityWrite,
	type CommunityWriteKind,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const community = new Hono<AppEnv>();

const objectIdPattern = /^[a-f\d]{24}$/i;

// True when the user's hourly budget or the global daily budget for this kind
// of community write is used up. The create handlers answer 429 then.
async function overWriteBudget(
	kind: CommunityWriteKind,
	userId: string
): Promise<boolean> {
	try {
		await admitCommunityWrite(kind, userId);
		return false;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return true;
		}
		throw error;
	}
}

const TOO_MANY_WRITES = { error: "Too many requests" } as const;

function escapeRegex(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function publicProfile(profile: BuilderProfileRecord) {
	return {
		id: profile._id.toString(),
		accountType: profile.accountType,
		bio: profile.bio,
		displayName: profile.displayName,
		handle: profile.handle,
		headline: profile.headline,
		isPublic: profile.isPublic,
		location: profile.location,
		openToWork: profile.openToWork,
		skills: profile.skills,
		websiteUrl: profile.websiteUrl,
	};
}

function publicProject(project: ShowcaseProjectRecord) {
	return {
		id: project._id.toString(),
		category: project.category,
		coverStyle: project.coverStyle,
		createdAt: project.createdAt,
		demoUrl: project.demoUrl,
		description: project.description,
		owner: { handle: project.ownerHandle, name: project.ownerName },
		sourceUrl: project.sourceUrl,
		tags: project.tags,
		tagline: project.tagline,
		title: project.title,
		type: project.type,
	};
}

function publicEvent(event: BuildEventRecord, viewerId?: string) {
	return {
		id: event._id.toString(),
		description: event.description,
		endsAt: event.endsAt,
		location: event.location,
		mode: event.mode,
		organizer: {
			handle: event.organizerHandle,
			name: event.organizerName,
		},
		participantCount: event.participantIds.length,
		joined: viewerId ? event.participantIds.includes(viewerId) : false,
		prize: event.prize,
		registrationUrl: event.registrationUrl,
		startsAt: event.startsAt,
		tags: event.tags,
		title: event.title,
		type: event.type,
	};
}

function publicPost(post: CommunityPostRecord, viewerId?: string) {
	return {
		id: post._id.toString(),
		author: { handle: post.authorHandle, name: post.authorName },
		body: post.body,
		comments: post.comments.slice(-5).map((comment) => ({
			id: comment._id.toString(),
			author: { handle: comment.authorHandle, name: comment.authorName },
			body: comment.body,
			createdAt: comment.createdAt,
		})),
		commentCount: post.comments.length,
		createdAt: post.createdAt,
		liked: viewerId ? post.likedBy.includes(viewerId) : false,
		likeCount: post.likedBy.length,
		projectId: post.projectId,
		tags: post.tags,
		type: post.type,
	};
}

community.get("/feed", zValidator("query", feedQuerySchema), async (c) => {
	const { limit, page, sort } = c.req.valid("query");
	const { CommunityPost } = await import("@updatenight/db");
	const skip = (page - 1) * limit;
	const filter = { status: "published", ownerPublic: true };
	const [posts, total] = await Promise.all([
		sort === "trending"
			? CommunityPost.aggregate<CommunityPostRecord>([
					{ $match: filter },
					{
						$addFields: {
							engagement: {
								$add: [{ $size: "$likedBy" }, { $size: "$comments" }],
							},
						},
					},
					{ $sort: { engagement: -1, createdAt: -1 } },
					{ $skip: skip },
					{ $limit: limit },
				])
			: CommunityPost.find(filter)
					.sort({ createdAt: -1 })
					.skip(skip)
					.limit(limit)
					.lean<CommunityPostRecord[]>(),
		CommunityPost.countDocuments(filter),
	]);
	const viewer = c.get("user");
	return c.json({
		items: posts.map((post) => publicPost(post, viewer?.id)),
		limit,
		page,
		total,
	});
});

community.post(
	"/feed",
	requireUserMiddleware(),
	zValidator("json", postInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}

		const input = c.req.valid("json");
		const { BuilderProfile, CommunityPost, ShowcaseProject } = await import(
			"@updatenight/db"
		);
		const profile = await BuilderProfile.findOne({
			userId: user.id,
			isPublic: true,
		}).lean<BuilderProfileRecord | null>();
		if (!profile) {
			return c.json({ error: "Create a public profile before posting." }, 409);
		}
		if (input.projectId) {
			const project = await ShowcaseProject.findOne({
				_id: input.projectId,
				status: "published",
				ownerPublic: true,
			}).select("_id");
			if (!project) {
				return c.json({ error: "Project not found." }, 404);
			}
		}
		if (await overWriteBudget("post", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		const post = await CommunityPost.create({
			authorId: user.id,
			authorHandle: profile.handle,
			authorName: profile.displayName,
			ownerPublic: profile.isPublic,
			body: input.body,
			projectId: input.projectId,
			tags: input.tags,
			type: input.type,
		});
		return c.json({ id: post._id.toString() }, 201);
	}
);

community.post("/feed/:postId/like", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const postId = c.req.param("postId");
	if (!objectIdPattern.test(postId)) {
		return c.json({ error: "Invalid post ID." }, 400);
	}

	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOne({
		_id: postId,
		status: "published",
		ownerPublic: true,
	})
		.select("likedBy")
		.lean<Pick<CommunityPostRecord, "likedBy"> | null>();
	if (!post) {
		return c.json({ error: "Post not found." }, 404);
	}

	const wasLiked = post.likedBy.includes(user.id);
	const update = wasLiked
		? { $pull: { likedBy: user.id } }
		: { $addToSet: { likedBy: user.id } };
	const updated = await CommunityPost.findByIdAndUpdate(postId, update, {
		new: true,
	})
		.select("likedBy")
		.lean<Pick<CommunityPostRecord, "likedBy"> | null>();
	return c.json({
		liked: !wasLiked,
		likeCount: updated?.likedBy.length ?? 0,
	});
});

community.post(
	"/feed/:postId/comments",
	requireUserMiddleware(),
	zValidator("json", commentInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const postId = c.req.param("postId");
		if (!objectIdPattern.test(postId)) {
			return c.json({ error: "Invalid post ID." }, 400);
		}

		const { BuilderProfile, CommunityPost } = await import("@updatenight/db");
		const profile = await BuilderProfile.findOne({
			userId: user.id,
			isPublic: true,
		}).lean<BuilderProfileRecord | null>();
		if (!profile) {
			return c.json({ error: "Create a public profile before replying." }, 409);
		}
		if (await overWriteBudget("comment", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		// The cap is part of the write itself, so racing replies cannot pass it.
		const openPost = { _id: postId, status: "published", ownerPublic: true };
		const updated = await CommunityPost.findOneAndUpdate(
			{
				...openPost,
				[`comments.${MAX_COMMENTS_PER_POST - 1}`]: { $exists: false },
			},
			{
				$push: {
					comments: {
						authorId: user.id,
						authorHandle: profile.handle,
						authorName: profile.displayName,
						body: c.req.valid("json").body,
					},
				},
			},
			{ new: true }
		)
			.select("comments")
			.lean<Pick<CommunityPostRecord, "comments"> | null>();
		if (!updated) {
			if (await CommunityPost.exists(openPost)) {
				return c.json({ error: "This post has reached its reply limit." }, 409);
			}
			return c.json({ error: "Post not found." }, 404);
		}
		const comment = updated.comments.at(-1);
		if (!comment) {
			return c.json({ error: "Could not save reply." }, 500);
		}
		return c.json(
			{
				commentCount: updated.comments.length,
				comment: {
					id: comment._id.toString(),
					author: {
						handle: comment.authorHandle,
						name: comment.authorName,
					},
					body: comment.body,
					createdAt: comment.createdAt,
				},
			},
			201
		);
	}
);

community.get(
	"/projects",
	zValidator("query", projectQuerySchema),
	async (c) => {
		const { category, limit, page, q, type } = c.req.valid("query");
		const { ShowcaseProject } = await import("@updatenight/db");
		const filter: Record<string, unknown> = {
			status: "published",
			ownerPublic: true,
		};
		if (category) {
			filter.category = category;
		}
		if (type) {
			filter.type = type;
		}
		if (q) {
			const search = new RegExp(escapeRegex(q), "i");
			filter.$or = [
				{ title: search },
				{ tagline: search },
				{ description: search },
				{ tags: search },
			];
		}

		const skip = (page - 1) * limit;
		const [projects, total] = await Promise.all([
			ShowcaseProject.find(filter)
				.sort({ createdAt: -1 })
				.skip(skip)
				.limit(limit)
				.lean<ShowcaseProjectRecord[]>(),
			ShowcaseProject.countDocuments(filter),
		]);
		return c.json({
			items: projects.map(publicProject),
			limit,
			page,
			total,
		});
	}
);

community.post(
	"/projects",
	requireUserMiddleware(),
	zValidator("json", projectInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { BuilderProfile, ShowcaseProject } = await import("@updatenight/db");
		const profile = await BuilderProfile.findOne({
			userId: user.id,
			isPublic: true,
		}).lean<BuilderProfileRecord | null>();
		if (!profile) {
			return c.json(
				{ error: "Create a public profile before adding work." },
				409
			);
		}
		if (await overWriteBudget("project", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		const input = c.req.valid("json");
		const project = await ShowcaseProject.create({
			...input,
			ownerId: user.id,
			ownerHandle: profile.handle,
			ownerName: profile.displayName,
		});
		return c.json({ id: project._id.toString() }, 201);
	}
);

community.get("/projects/:projectId", async (c) => {
	const projectId = c.req.param("projectId");
	if (!objectIdPattern.test(projectId)) {
		return c.json({ error: "Project not found." }, 404);
	}

	const { ShowcaseProject } = await import("@updatenight/db");
	const project = await ShowcaseProject.findOne({
		_id: projectId,
		status: "published",
		ownerPublic: true,
	}).lean<ShowcaseProjectRecord | null>();
	if (!project) {
		return c.json({ error: "Project not found." }, 404);
	}
	return c.json(publicProject(project));
});

community.get("/talent", zValidator("query", talentQuerySchema), async (c) => {
	const { limit, openToWork, page, q, skill } = c.req.valid("query");
	const { BuilderProfile, ShowcaseProject } = await import("@updatenight/db");
	const filter: Record<string, unknown> = {
		accountType: "builder",
		isPublic: true,
	};
	if (skill) {
		filter.skills = skill.toLowerCase();
	}
	if (openToWork) {
		filter.openToWork = true;
	}
	if (q) {
		const search = new RegExp(escapeRegex(q), "i");
		filter.$or = [
			{ displayName: search },
			{ handle: search },
			{ headline: search },
			{ bio: search },
			{ skills: search },
		];
	}

	const skip = (page - 1) * limit;
	const [profiles, total] = await Promise.all([
		BuilderProfile.find(filter)
			.sort({ openToWork: -1, updatedAt: -1 })
			.skip(skip)
			.limit(limit)
			.lean<BuilderProfileRecord[]>(),
		BuilderProfile.countDocuments(filter),
	]);
	const userIds = profiles.map((profile) => profile.userId);
	const projectCounts = await ShowcaseProject.aggregate<{
		_id: string;
		count: number;
	}>([
		{
			$match: {
				ownerId: { $in: userIds },
				ownerPublic: true,
				status: "published",
			},
		},
		{ $group: { _id: "$ownerId", count: { $sum: 1 } } },
	]);
	const countByOwner = new Map(
		projectCounts.map((item) => [item._id, item.count])
	);

	return c.json({
		items: profiles.map((profile) => ({
			...publicProfile(profile),
			projectCount: countByOwner.get(profile.userId) ?? 0,
		})),
		limit,
		page,
		total,
	});
});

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
			if (
				typeof error === "object" &&
				error !== null &&
				"code" in error &&
				error.code === 11_000
			) {
				return c.json({ error: "That handle is already taken." }, 409);
			}
			throw error;
		}
	}
);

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
	const [projects, posts] = await Promise.all([
		ShowcaseProject.find({
			ownerId: profile.userId,
			ownerPublic: true,
			status: "published",
		})
			.sort({ createdAt: -1 })
			.limit(24)
			.lean<ShowcaseProjectRecord[]>(),
		CommunityPost.find({
			authorId: profile.userId,
			ownerPublic: true,
			status: "published",
		})
			.sort({ createdAt: -1 })
			.limit(6)
			.lean<CommunityPostRecord[]>(),
	]);
	return c.json({
		profile: publicProfile(profile),
		projects: projects.map(publicProject),
		posts: posts.map((post) => publicPost(post)),
	});
});

community.get("/events", zValidator("query", eventQuerySchema), async (c) => {
	const { limit, page, q, type, window } = c.req.valid("query");
	const { BuildEvent } = await import("@updatenight/db");
	const filter: Record<string, unknown> = {
		status: "published",
		ownerPublic: true,
	};
	if (type) {
		filter.type = type;
	}
	const now = new Date();
	if (window === "upcoming") {
		filter.endsAt = { $gte: now };
	} else if (window === "past") {
		filter.endsAt = { $lt: now };
	}
	if (q) {
		const search = new RegExp(escapeRegex(q), "i");
		filter.$or = [{ title: search }, { description: search }, { tags: search }];
	}

	const skip = (page - 1) * limit;
	const [events, total] = await Promise.all([
		BuildEvent.find(filter)
			.sort(window === "past" ? { startsAt: -1 } : { startsAt: 1 })
			.skip(skip)
			.limit(limit)
			.lean<BuildEventRecord[]>(),
		BuildEvent.countDocuments(filter),
	]);
	const viewer = c.get("user");
	return c.json({
		items: events.map((event) => publicEvent(event, viewer?.id)),
		limit,
		page,
		total,
	});
});

community.get("/events/:eventId", async (c) => {
	const eventId = c.req.param("eventId");
	if (!objectIdPattern.test(eventId)) {
		return c.json({ error: "Event not found." }, 404);
	}

	const { BuildEvent } = await import("@updatenight/db");
	const event = await BuildEvent.findOne({
		_id: eventId,
		status: "published",
		ownerPublic: true,
	}).lean<BuildEventRecord | null>();
	if (!event) {
		return c.json({ error: "Event not found." }, 404);
	}
	return c.json(publicEvent(event, c.get("user")?.id));
});

community.post(
	"/events",
	requireUserMiddleware(),
	zValidator("json", eventInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const input = c.req.valid("json");
		if (new Date(input.startsAt) < new Date()) {
			return c.json({ error: "Start time must be in the future." }, 400);
		}

		const { BuildEvent, BuilderProfile } = await import("@updatenight/db");
		const profile = await BuilderProfile.findOne({
			userId: user.id,
			isPublic: true,
		}).lean<BuilderProfileRecord | null>();
		if (!profile) {
			return c.json({ error: "Create a public profile before hosting." }, 409);
		}
		if (await overWriteBudget("event", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		const event = await BuildEvent.create({
			...input,
			organizerId: user.id,
			organizerHandle: profile.handle,
			organizerName: profile.displayName,
			ownerPublic: profile.isPublic,
			startsAt: new Date(input.startsAt),
			endsAt: new Date(input.endsAt),
		});
		return c.json({ id: event._id.toString() }, 201);
	}
);

community.post("/events/:eventId/join", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const eventId = c.req.param("eventId");
	if (!objectIdPattern.test(eventId)) {
		return c.json({ error: "Event not found." }, 404);
	}

	const { BuildEvent } = await import("@updatenight/db");
	const event = await BuildEvent.findOneAndUpdate(
		{
			_id: eventId,
			status: "published",
			ownerPublic: true,
			endsAt: { $gte: new Date() },
		},
		{ $addToSet: { participantIds: user.id } },
		{ new: true }
	)
		.select("participantIds")
		.lean<Pick<BuildEventRecord, "participantIds"> | null>();
	if (!event) {
		return c.json({ error: "Registration is closed." }, 409);
	}
	return c.json({
		participantCount: event.participantIds.length,
		joined: true,
	});
});

community.post("/events/:eventId/leave", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const eventId = c.req.param("eventId");
	if (!objectIdPattern.test(eventId)) {
		return c.json({ error: "Event not found." }, 404);
	}

	const { BuildEvent } = await import("@updatenight/db");
	const event = await BuildEvent.findOneAndUpdate(
		{
			_id: eventId,
			status: "published",
			ownerPublic: true,
			participantIds: user.id,
		},
		{ $pull: { participantIds: user.id } },
		{ new: true }
	)
		.select("participantIds")
		.lean<Pick<BuildEventRecord, "participantIds"> | null>();
	if (!event) {
		return c.json(
			{ error: "Event not found or registration already removed." },
			404
		);
	}
	return c.json({
		participantCount: event.participantIds.length,
		joined: false,
	});
});

export { community };
