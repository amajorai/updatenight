import { zValidator } from "@hono/zod-validator";
import type {
	BuilderProfileRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import { Hono } from "hono";
import {
	projectInputSchema,
	projectQuerySchema,
	talentQuerySchema,
} from "../lib/community-schemas.ts";
import { escapeRegex } from "../lib/keyword-search.ts";
import { isObjectId } from "../lib/object-id.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import {
	publicProfile,
	publicProject,
} from "./community-public-shapes.ts";
import {
	overWriteBudget,
	TOO_MANY_WRITES,
} from "./community-write-budget.ts";

// Showcase project and talent directory routes. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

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
	if (!isObjectId(projectId)) {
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

export { community as communityProjectRoutes };
