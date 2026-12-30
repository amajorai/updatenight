import { zValidator } from "@hono/zod-validator";
import { JOB_REMOTE, JOB_ROLES, type PublicJob } from "@updatenight/types/jobs";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { matchJob } from "../lib/job-match.ts";
import { verifiedPosterJobs } from "../lib/job-posters.ts";
import { type JobRow, publicJob, stackKey } from "../lib/jobs.ts";
import {
	candidateState,
	listedFilter,
	matchCandidate,
	matchesFor,
	postingTeams,
	setOpenToWork,
	verifiedOrgIds,
} from "../lib/jobs-store.ts";
import { anyFieldContains, escapeRegex } from "../lib/keyword-search.ts";
import { findPage } from "../lib/paged-find.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { assertOrgMember } from "./organizations.ts";

/**
 * The public job board: the jobs that list now (open, in date, from a team
 * whose domain is still verified), one job page, and for a signed-in person
 * who is open to work, the jobs that fit them and why.
 */

export const JOBS_PAGE_SIZE = 20;

const jobs = new Hono<AppEnv>();

jobs.use("/matches", requireUserMiddleware());
jobs.use("/open-to-work", requireUserMiddleware());
jobs.use("/posting-teams", requireUserMiddleware());

const listQuery = z.object({
	role: z.enum(JOB_ROLES).optional().catch(undefined),
	remote: z.enum(JOB_REMOTE).optional().catch(undefined),
	location: z.string().trim().max(80).optional().catch(undefined),
	stack: z.string().trim().max(40).optional().catch(undefined),
	q: z.string().trim().max(100).optional().catch(undefined),
	page: z.coerce.number().int().min(1).max(50).catch(1).default(1),
});

export type JobListQuery = z.infer<typeof listQuery>;

/** The database filter of the list's own filters (before the listed rule). */
export function jobListFilter(query: JobListQuery): Record<string, unknown> {
	const filter: Record<string, unknown> = {};
	if (query.role) {
		filter.role = query.role;
	}
	if (query.remote) {
		filter.remote = query.remote;
	}
	if (query.location) {
		filter.location = { $regex: escapeRegex(query.location), $options: "i" };
	}
	const key = query.stack ? stackKey(query.stack) : "";
	if (key) {
		filter.stackKeys = key;
	}
	if (query.q) {
		filter.$or = anyFieldContains(query.q, [
			"title",
			"companyName",
			"description",
		]);
	}
	return filter;
}

// GET /jobs lists the jobs that list now, newest first, a page at a time.
jobs.get("/", zValidator("query", listQuery), async (c) => {
	const query = c.req.valid("query");
	const { Job } = await connectedDb();
	const now = new Date();
	const page = await findPage<JobRow>(
		Job,
		await listedFilter(jobListFilter(query), now),
		{ createdAt: -1 },
		{ page: query.page, limit: JOBS_PAGE_SIZE }
	);
	const posters = await verifiedPosterJobs(page.items);
	c.header("Cache-Control", "public, max-age=60");
	return c.json({
		...page,
		items: page.items.map((row) =>
			publicJob(row, now, posters.has(String(row._id)))
		),
	});
});

// GET /jobs/matches: the listed jobs that fit the signed-in person, and
// whether they have a profile to be matched from at all.
jobs.get("/matches", async (c) => {
	const user = c.get("user") as { id: string };
	const { candidate, hasProfile } = await candidateState(user.id);
	if (!candidate) {
		return c.json({ hasProfile, openToWork: false, matches: [] });
	}
	return c.json({
		hasProfile,
		openToWork: true,
		matches: await matchesFor(candidate, user.id),
	});
});

const openToWorkBody = z.object({ openToWork: z.boolean() });

// PUT /jobs/open-to-work turns matching on or off from the jobs pages. A
// person with no builder profile gets a 409: the profile page makes one.
jobs.put("/open-to-work", zValidator("json", openToWorkBody), async (c) => {
	const user = c.get("user") as { id: string };
	const { openToWork } = c.req.valid("json");
	if (!(await setOpenToWork(user.id, openToWork))) {
		return c.json(
			{ error: "Make your builder profile first", hasProfile: false },
			409
		);
	}
	return c.json({ hasProfile: true, openToWork });
});

// GET /jobs/posting-teams: the person's teams and whether each may post.
jobs.get("/posting-teams", async (c) => {
	const user = c.get("user") as { id: string };
	return c.json({ teams: await postingTeams(user.id) });
});

// GET /jobs/:slug is one job. A closed or lapsed job still answers, marked
// not open, so an old link explains itself instead of breaking.
jobs.get("/:slug", async (c) => {
	const slug = c.req.param("slug");
	const { Job } = await connectedDb();
	const row = await Job.findOne({ slug }).lean<JobRow | null>();
	if (!row) {
		return c.json({ error: "Not found" }, 404);
	}
	const [verifiedOrgs, posters] = await Promise.all([
		verifiedOrgIds(),
		verifiedPosterJobs([row]),
	]);
	const job: PublicJob = publicJob(row, new Date(), posters.size > 0);
	job.open = job.open && verifiedOrgs.includes(row.orgId);
	const user = c.get("user") as { id: string } | null | undefined;
	if (!user) {
		return c.json({ job, match: null, canEdit: false });
	}
	const [member, who] = await Promise.all([
		assertOrgMember(user.id, row.orgId),
		job.open ? matchCandidate(user.id) : Promise.resolve(null),
	]);
	// A job of the viewer's own team is not an offer to them.
	const match = who && !member ? matchJob(row, who) : null;
	const canEdit = member?.role === "owner" || member?.role === "admin";
	return c.json({
		job,
		match: match && match.score > 0 ? match : null,
		canEdit,
		// Editors need the team for the edit, close and delete calls under
		// /organizations/:orgId/jobs; nobody else sees it.
		...(canEdit ? { teamId: row.orgId } : {}),
	});
});

export { jobs };
