import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import { MAX_OPEN_JOBS } from "@updatenight/types/jobs";
import { Hono } from "hono";
import { alertNewJobs } from "../lib/alerts/job-alerts.ts";
import { connectedDb } from "../lib/connected-db.ts";
import { verifiedPosterJobs } from "../lib/job-posters.ts";
import {
	type JobRow,
	jobFormIssue,
	jobInputSchema,
	jobPatchSchema,
	jobSlug,
	listedUntil,
	publicJob,
	stackKey,
} from "../lib/jobs.ts";
import { forgetJobCount, teamIdentity } from "../lib/jobs-store.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { assertOrgMember } from "./organizations.ts";

/**
 * A team's own jobs: every member sees them, owners and admins post, edit,
 * close, reopen and delete. Posting or reopening needs a verified domain;
 * the job carries the team's name, logo and domain as they are then.
 */

export const VERIFY_FIRST =
	"Verify a domain for this team before you post a job.";

const orgJobs = new Hono<AppEnv>();

orgJobs.use("/:orgId/jobs", requireUserMiddleware());
orgJobs.use("/:orgId/jobs/*", requireUserMiddleware());

async function memberRole(userId: string, orgId: string) {
	return (await assertOrgMember(userId, orgId))?.role ?? null;
}

const canManage = (role: string | null) => role === "owner" || role === "admin";

const TOO_MANY_OPEN = `A team can have ${MAX_OPEN_JOBS} open jobs. Close one first.`;

async function countOpenJobs(orgId: string): Promise<number> {
	const { Job } = await connectedDb();
	return await Job.countDocuments({ orgId, status: "open" });
}

/**
 * Opens a closed job and answers whether there was room. Requests at the
 * same moment can all find room, so this counts again afterwards and closes
 * the job when the team is over the limit.
 */
async function reopenJob(row: JobRow): Promise<boolean> {
	if ((await countOpenJobs(row.orgId)) >= MAX_OPEN_JOBS) {
		return false;
	}
	const { Job } = await connectedDb();
	const own = { _id: row._id, orgId: row.orgId };
	await Job.updateOne(own, {
		$set: { expiresAt: listedUntil(new Date()), status: "open" },
	});
	if ((await countOpenJobs(row.orgId)) <= MAX_OPEN_JOBS) {
		return true;
	}
	await Job.updateOne(own, {
		$set: { expiresAt: row.expiresAt, status: row.status },
	});
	return false;
}

/** Jobs as their team's settings show them. */
async function teamJobs(rows: JobRow[]) {
	const posters = await verifiedPosterJobs(rows);
	return rows.map((row) => ({
		...publicJob(row, new Date(), posters.has(String(row._id))),
		status: row.status,
	}));
}

// GET /organizations/:orgId/jobs lists the team's jobs, newest first.
orgJobs.get("/:orgId/jobs", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId } = c.req.param();
	if (!(await memberRole(user.id, orgId))) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const { Job } = await connectedDb();
	const rows = await Job.find({ orgId })
		.sort({ createdAt: -1 })
		.limit(200)
		.lean<JobRow[]>();
	return c.json({ jobs: await teamJobs(rows) });
});

// POST /organizations/:orgId/jobs posts a job.
orgJobs.post(
	"/:orgId/jobs",
	zValidator("json", jobInputSchema, (result, c) =>
		result.success ? undefined : c.json(jobFormIssue(result.error), 400)
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { orgId } = c.req.param();
		if (!canManage(await memberRole(user.id, orgId))) {
			return c.json({ error: "Only owners and admins can post a job." }, 403);
		}
		const identity = await teamIdentity(orgId);
		if (!identity) {
			return c.json({ error: VERIFY_FIRST, code: "verify_domain" }, 403);
		}
		const { Job } = await connectedDb();
		if ((await countOpenJobs(orgId)) >= MAX_OPEN_JOBS) {
			return c.json({ error: TOO_MANY_OPEN }, 409);
		}
		const input = c.req.valid("json");
		const now = new Date();
		const created = await Job.create({
			...input,
			...identity,
			applyUrl: input.applyUrl || undefined,
			applyEmail: input.applyEmail || undefined,
			stackKeys: input.stack.map(stackKey),
			orgId,
			slug: jobSlug(input.title),
			status: "open",
			expiresAt: listedUntil(now),
			createdBy: user.id,
		});
		// Posts at the same moment can all find room, so count again.
		if ((await countOpenJobs(orgId)) > MAX_OPEN_JOBS) {
			await Job.deleteOne({ _id: created._id, orgId });
			return c.json({ error: TOO_MANY_OPEN }, 409);
		}
		forgetJobCount();
		alertNewJobs();
		const [job] = await teamJobs([created.toObject() as JobRow]);
		return c.json(job, 201);
	}
);

async function findTeamJob(orgId: string, id: string) {
	if (!isObjectId(id)) {
		return null;
	}
	const { Job } = await connectedDb();
	return await Job.findOne({ _id: id, orgId }).lean<JobRow | null>();
}

// PATCH /organizations/:orgId/jobs/:id edits, closes or reopens a job.
orgJobs.patch(
	"/:orgId/jobs/:id",
	zValidator("json", jobPatchSchema, (result, c) =>
		result.success ? undefined : c.json(jobFormIssue(result.error), 400)
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { orgId, id } = c.req.param();
		if (!canManage(await memberRole(user.id, orgId))) {
			return c.json({ error: "Only owners and admins can edit a job." }, 403);
		}
		const row = await findTeamJob(orgId, id);
		if (!row) {
			return c.json({ error: "Not found" }, 404);
		}
		const patch = c.req.valid("json");
		const applyUrl = patch.applyUrl ?? row.applyUrl ?? "";
		const applyEmail = patch.applyEmail ?? row.applyEmail ?? "";
		if (!(applyUrl || applyEmail)) {
			return c.json({ error: "Add a link or an email to apply." }, 400);
		}
		const identity = await teamIdentity(orgId);
		const reopening = patch.status === "open";
		if (reopening && !identity) {
			return c.json({ error: VERIFY_FIRST, code: "verify_domain" }, 403);
		}
		if (reopening && row.status !== "open" && !(await reopenJob(row))) {
			return c.json({ error: TOO_MANY_OPEN }, 409);
		}
		const set: Record<string, unknown> = { ...patch, ...(identity ?? {}) };
		const unset: Record<string, 1> = {};
		for (const [field, value] of [
			["applyUrl", applyUrl],
			["applyEmail", applyEmail],
		] as const) {
			if (value) {
				set[field] = value;
			} else {
				delete set[field];
				unset[field] = 1;
			}
		}
		if (patch.stack) {
			set.stackKeys = patch.stack.map(stackKey);
		}
		if (reopening) {
			set.expiresAt = listedUntil(new Date());
		}
		const { Job } = await connectedDb();
		const fresh = await Job.findOneAndUpdate(
			{ _id: row._id, orgId },
			{
				$set: set,
				...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
			},
			{ new: true }
		).lean<JobRow | null>();
		forgetJobCount();
		const [job] = await teamJobs([fresh ?? row]);
		return c.json(job);
	}
);

// DELETE /organizations/:orgId/jobs/:id removes a job for good.
orgJobs.delete("/:orgId/jobs/:id", async (c) => {
	const user = c.get("user") as { id: string };
	const { orgId, id } = c.req.param();
	if (!canManage(await memberRole(user.id, orgId))) {
		return c.json({ error: "Only owners and admins can delete a job." }, 403);
	}
	if (!isObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const { Job } = await connectedDb();
	const deleted = await Job.findOneAndDelete({ _id: id, orgId });
	if (!deleted) {
		return c.json({ error: "Not found" }, 404);
	}
	forgetJobCount();
	return c.json({ ok: true });
});

export { orgJobs };
