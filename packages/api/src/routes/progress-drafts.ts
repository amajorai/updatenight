import { zValidator } from "@hono/zod-validator";
import type { ProgressDraftRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { serverSiteUrl } from "@updatenight/env/site";
import {
	checkProgressDraft,
	normalizeDraftProject,
	normalizeProgressDraft,
	PROGRESS_DRAFT_MAX_PENDING,
	PROGRESS_DRAFT_SOURCES,
	PROGRESS_REVIEW_COMMAND,
	type ProgressDraft,
	type ProgressDraftProblem,
} from "@updatenight/types/progress";
import { Hono } from "hono";
import { z } from "zod";
import { createCommunityPost, PostWriteError } from "../lib/community-posts.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicProfileOf } from "./community-visibility.ts";

/**
 * Progress drafts: short "shipped X today" posts `un progress` writes from
 * the member's git commits and token use. A draft never posts by itself.
 * Only its owner posts it, after reading it in a terminal (`un progress`,
 * or `un progress review` for drafts saved with --save); the approve route
 * claims a pending draft with one conditional write, so a draft posts at
 * most once. Every write checks the rules of packages/types/src/progress.ts
 * again.
 */

const DAY_MS = 86_400_000;
/** A pending draft is removed this long after it was written. */
const PENDING_KEEP_MS = 30 * DAY_MS;
/** A posted or discarded draft is removed this long after the decision. */
const DECIDED_KEEP_MS = 7 * DAY_MS;
/** New drafts one member may write in a day. */
export const DRAFTS_PER_DAY = 30;
/** Longest text a request may carry; the rules then ask for far less. */
const RAW_MAX = 4000;

const draftInputSchema = z.object({
	body: z.string().max(RAW_MAX),
	project: z.string().max(RAW_MAX).nullish(),
	source: z.enum(PROGRESS_DRAFT_SOURCES).default("cli"),
});
const editInputSchema = z.object({ body: z.string().max(RAW_MAX) });
const approveInputSchema = z.object({
	body: z.string().max(RAW_MAX).optional(),
});

type DraftFields = Pick<
	ProgressDraftRecord,
	"_id" | "body" | "createdAt" | "project" | "source"
>;
const DRAFT_FIELDS = "_id body createdAt project source";

function draftShape(draft: DraftFields): ProgressDraft {
	return {
		body: draft.body,
		createdAt: new Date(draft.createdAt).toISOString(),
		id: draft._id.toString(),
		project: draft.project ?? null,
		source: draft.source as ProgressDraft["source"],
	};
}

function rejected(problems: ProgressDraftProblem[]) {
	return {
		error: "draft-rejected",
		message: problems.map((problem) => problem.message).join(" "),
		problems,
	} as const;
}

function pendingOf(userId: string, draftId: string) {
	return { _id: draftId, status: "pending", userId };
}

function later(ms: number): Date {
	return new Date(Date.now() + ms);
}

const progressDrafts = new Hono<AppEnv>();
progressDrafts.use("*", requireUserMiddleware());

// The member's drafts that wait for review, newest first.
progressDrafts.get("/", async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const { ProgressDraft } = await import("@updatenight/db");
	const drafts = await ProgressDraft.find({
		expiresAt: { $gt: new Date() },
		status: "pending",
		userId: user.id,
	})
		.select(DRAFT_FIELDS)
		.sort({ createdAt: -1 })
		.limit(PROGRESS_DRAFT_MAX_PENDING)
		.lean<DraftFields[]>();
	return c.json({ items: drafts.map(draftShape) });
});

// A new draft. It waits for the owner; nothing is posted here.
progressDrafts.post("/", zValidator("json", draftInputSchema), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const input = c.req.valid("json");
	const body = normalizeProgressDraft(input.body);
	const problems = checkProgressDraft(body);
	if (problems.length > 0) {
		return c.json(rejected(problems), 422);
	}
	if (!(await publicProfileOf(user.id))) {
		return c.json(
			{
				error: "no-profile",
				message: `Set up a public profile at ${serverSiteUrl()}/portfolio before drafting posts.`,
			},
			409
		);
	}
	const { ProgressDraft } = await import("@updatenight/db");
	const [pending, today] = await Promise.all([
		ProgressDraft.countDocuments({
			expiresAt: { $gt: new Date() },
			status: "pending",
			userId: user.id,
		}),
		ProgressDraft.countDocuments({
			createdAt: { $gt: new Date(Date.now() - DAY_MS) },
			userId: user.id,
		}),
	]);
	if (pending >= PROGRESS_DRAFT_MAX_PENDING) {
		return c.json(
			{
				error: "too-many-drafts",
				message: `${PROGRESS_DRAFT_MAX_PENDING} drafts are waiting. Post or discard some with ${PROGRESS_REVIEW_COMMAND} first.`,
			},
			429
		);
	}
	if (today >= DRAFTS_PER_DAY) {
		return c.json(
			{
				error: "too-many-drafts",
				message: `You can write ${DRAFTS_PER_DAY} drafts a day. Try again tomorrow.`,
			},
			429
		);
	}
	const draft = await ProgressDraft.create({
		body,
		expiresAt: later(PENDING_KEEP_MS),
		project: normalizeDraftProject(input.project),
		source: input.source,
		userId: user.id,
	});
	return c.json({ draft: draftShape(draft.toObject() as DraftFields) }, 201);
});

// Changes the text of a pending draft.
progressDrafts.patch(
	"/:draftId",
	zValidator("json", editInputSchema),
	async (c) => {
		const user = c.get("user");
		const draftId = c.req.param("draftId");
		if (!(user && isObjectId(draftId))) {
			return c.json({ error: "Draft not found." }, 404);
		}
		const body = normalizeProgressDraft(c.req.valid("json").body);
		const problems = checkProgressDraft(body);
		if (problems.length > 0) {
			return c.json(rejected(problems), 422);
		}
		const { ProgressDraft } = await import("@updatenight/db");
		const draft = await ProgressDraft.findOneAndUpdate(
			pendingOf(user.id, draftId),
			{ $set: { body } },
			{ new: true }
		)
			.select(DRAFT_FIELDS)
			.lean<DraftFields | null>();
		if (!draft) {
			return c.json({ error: "Draft not found." }, 404);
		}
		return c.json({ draft: draftShape(draft) });
	}
);

// The owner posts a draft, as it reads or with the text they edited. The
// draft is claimed first, so two approvals post once; when the post cannot
// be written the draft goes back to pending.
progressDrafts.post(
	"/:draftId/approve",
	zValidator("json", approveInputSchema),
	async (c) => {
		const user = c.get("user");
		const draftId = c.req.param("draftId");
		if (!(user && isObjectId(draftId))) {
			return c.json({ error: "Draft not found." }, 404);
		}
		const { ProgressDraft } = await import("@updatenight/db");
		const current = await ProgressDraft.findOne(pendingOf(user.id, draftId))
			.select("_id body expiresAt")
			.lean<Pick<ProgressDraftRecord, "_id" | "body" | "expiresAt"> | null>();
		if (!current) {
			return c.json({ error: "Draft not found." }, 404);
		}
		const body = normalizeProgressDraft(
			c.req.valid("json").body ?? current.body
		);
		const problems = checkProgressDraft(body);
		if (problems.length > 0) {
			return c.json(rejected(problems), 422);
		}
		const claimed = await ProgressDraft.findOneAndUpdate(
			pendingOf(user.id, draftId),
			{
				$set: {
					body,
					decidedAt: new Date(),
					expiresAt: later(DECIDED_KEEP_MS),
					status: "posted",
				},
			},
			{ new: true }
		)
			.select("_id")
			.lean<Pick<ProgressDraftRecord, "_id"> | null>();
		if (!claimed) {
			return c.json({ error: "Draft not found." }, 404);
		}
		const release = () =>
			ProgressDraft.updateOne(
				{ _id: draftId, status: "posted", postId: null },
				{
					$set: {
						body: current.body,
						decidedAt: null,
						expiresAt: current.expiresAt,
						status: "pending",
					},
				}
			);
		let postId: string;
		try {
			({ id: postId } = await createCommunityPost(user.id, {
				body,
				tags: [],
				type: "build-update",
			}));
		} catch (error) {
			await release();
			if (!(error instanceof PostWriteError)) {
				throw error;
			}
			if (error.reason === "too_many_writes") {
				return c.json({ error: "Too many requests" }, 429);
			}
			return c.json(
				{ error: error.message },
				error.reason === "no_profile" ? 409 : 404
			);
		}
		await ProgressDraft.updateOne({ _id: draftId }, { $set: { postId } });
		return c.json(
			{ postId, postUrl: `${serverSiteUrl()}/posts/${postId}` },
			201
		);
	}
);

// Throws a pending draft away.
progressDrafts.delete("/:draftId", async (c) => {
	const user = c.get("user");
	const draftId = c.req.param("draftId");
	if (!(user && isObjectId(draftId))) {
		return c.json({ error: "Draft not found." }, 404);
	}
	const { ProgressDraft } = await import("@updatenight/db");
	const draft = await ProgressDraft.findOneAndUpdate(
		pendingOf(user.id, draftId),
		{
			$set: {
				decidedAt: new Date(),
				expiresAt: later(DECIDED_KEEP_MS),
				status: "discarded",
			},
		},
		{ new: true }
	)
		.select("_id")
		.lean<Pick<ProgressDraftRecord, "_id"> | null>();
	if (!draft) {
		return c.json({ error: "Draft not found." }, 404);
	}
	return c.json({ ok: true });
});

export { progressDrafts };
