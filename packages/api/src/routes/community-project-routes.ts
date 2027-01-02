import { zValidator } from "@hono/zod-validator";
import type {
	BuilderProfileRecord,
	ShowcaseProjectRecord,
} from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import {
	projectInputSchema,
	projectQuerySchema,
	projectTitleSchema,
	talentQuerySchema,
} from "../lib/community-schemas.ts";
import { anyFieldContains, sameText } from "../lib/keyword-search.ts";
import { findPage } from "../lib/paged-find.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import {
	projectDomainsOn,
	publicProjects,
} from "./community-project-verified.ts";
import { publicProfile } from "./community-public-shapes.ts";
import { LISTED, publicProfileOf } from "./community-visibility.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Showcase project and talent directory routes. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

/** Rows with `q` in one of `fields`; "@ada" also finds the handle "ada". */
function searchWithHandle(
	q: string,
	fields: readonly string[],
	handleField: string
): Record<string, RegExp>[] {
	const clauses = anyFieldContains(q, fields);
	const handle = q.startsWith("@") ? q.slice(1) : "";
	return handle
		? [...clauses, ...anyFieldContains(handle, [handleField])]
		: clauses;
}

/** Projects whose own text or whose builder matches `q`. */
function projectSearch(q: string): Record<string, RegExp>[] {
	return searchWithHandle(
		q,
		["title", "tagline", "description", "tags", "ownerName", "ownerHandle"],
		"ownerHandle"
	);
}

community.get(
	"/projects",
	zValidator("query", projectQuerySchema),
	async (c) => {
		const { category, limit, page, q, type } = c.req.valid("query");
		const { ShowcaseProject } = await import("@updatenight/db");
		const filter: Record<string, unknown> = { ...LISTED };
		if (category) {
			filter.category = sameText(category);
		}
		if (type) {
			filter.type = type;
		}
		if (q) {
			filter.$or = projectSearch(q);
		}

		const found = await findPage<ShowcaseProjectRecord>(
			ShowcaseProject,
			filter,
			{ createdAt: -1 },
			{ limit, page }
		);
		return c.json({ ...found, items: await publicProjects(found.items) });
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
		const { ShowcaseProject } = await import("@updatenight/db");
		const profile = await publicProfileOf(user.id);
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
	// The owner also opens their own work while their profile is hidden.
	const viewerId = c.get("user")?.id;
	const shown = viewerId
		? { $or: [LISTED, { ownerId: viewerId, status: "published" }] }
		: LISTED;
	const project = await ShowcaseProject.findOne({
		_id: projectId,
		...shown,
	}).lean<ShowcaseProjectRecord | null>();
	if (!project) {
		return c.json({ error: "Project not found." }, 404);
	}
	const [shape] = await publicProjects([project]);
	const own = project.ownerId === viewerId;
	if (own) {
		c.header("Cache-Control", "private, no-store");
	}
	const canVerify = own && Boolean(project.demoUrl) && projectDomainsOn();
	return c.json({
		...shape,
		...(canVerify ? { canVerify } : {}),
		...(own ? { mine: true } : {}),
	});
});

// The owner gives a project another name; nothing else of it changes here.
community.patch(
	"/projects/:projectId",
	requireUserMiddleware(),
	zValidator("json", projectTitleSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const projectId = c.req.param("projectId");
		if (!isObjectId(projectId)) {
			return c.json({ error: "Project not found." }, 404);
		}
		if (await overWriteBudget("project", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const { ShowcaseProject } = await import("@updatenight/db");
		const project = await ShowcaseProject.findOneAndUpdate(
			{ _id: projectId, ownerId: user.id, status: "published" },
			{ $set: c.req.valid("json") },
			{ new: true }
		).lean<ShowcaseProjectRecord | null>();
		return project
			? c.json({ id: projectId, title: project.title })
			: c.json({ error: "Project not found." }, 404);
	}
);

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
		filter.$or = searchWithHandle(
			q,
			["displayName", "handle", "headline", "bio", "skills"],
			"handle"
		);
	}

	const found = await findPage<BuilderProfileRecord>(
		BuilderProfile,
		filter,
		{ openToWork: -1, updatedAt: -1 },
		{ limit, page }
	);
	const userIds = found.items.map((profile) => profile.userId);
	const projectCounts = await ShowcaseProject.aggregate<{
		_id: string;
		count: number;
	}>([
		{
			$match: {
				ownerId: { $in: userIds },
				...LISTED,
			},
		},
		{ $group: { _id: "$ownerId", count: { $sum: 1 } } },
	]);
	const countByOwner = new Map(
		projectCounts.map((item) => [item._id, item.count])
	);

	return c.json({
		...found,
		items: found.items.map((profile) => ({
			...publicProfile(profile),
			projectCount: countByOwner.get(profile.userId) ?? 0,
		})),
	});
});

export { community as communityProjectRoutes };
