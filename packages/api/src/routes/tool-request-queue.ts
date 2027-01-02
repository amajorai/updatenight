import { zValidator } from "@hono/zod-validator";
import type {
	ToolRequestDraft,
	ToolRequestStatus,
} from "@updatenight/types/tool-request";
import { Hono } from "hono";
import { z } from "zod";
import { tellRequester } from "../lib/alerts/request-alert.ts";
import { connectedDb } from "../lib/connected-db.ts";
import { indexPublishedEntry } from "../lib/entry-index.ts";
import { notifyEntriesPublished } from "../lib/indexnow-publish.ts";
import { entryIdSchema } from "../lib/public-writes.ts";
import {
	directoryCandidates,
	findDuplicate,
	slugify,
} from "../lib/tool-request-dedupe.ts";
import { reviewNow } from "../lib/tool-request-review-run.ts";
import {
	approvalEntry,
	draftInput,
	type QueueAction,
	rejectInput,
	requestDraft,
	transition,
	uniqueSlug,
} from "../lib/tool-request-state.ts";
import type { AppEnv } from "../types.ts";

// The admin queue of directory requests, mounted at /tool-requests/admin
// behind the admin guard. Approve puts the entry live, edit changes the
// draft it will use, reject stores the reason the requester sees, and reopen
// undoes either decision. Every decision is written to the audit log.

const queue = new Hono<AppEnv>();

const ADMIN_LIST_LIMIT = 500;
// Paid fast-track requests that still wait for review.
const WAITING_FAST_TRACK = { priority: true, status: "pending" } as const;
const OPEN_STATUSES = ["pending", "reviewed"];
const NOT_FOUND = { error: "Request not found" } as const;
const OBJECT_ID = /^[a-f\d]{24}$/i;

interface StoredRequest {
	_id: unknown;
	draft?: ToolRequestDraft | null;
	entry?: { entryId: string } | null;
	kind?: "mcp" | "skill" | "tool" | null;
	name?: string | null;
	ogDescription?: string | null;
	ogImage?: string | null;
	ogTitle?: string | null;
	status: ToolRequestStatus;
	url: string;
	userId?: string | null;
}

interface Actor {
	id: string;
}

async function loadRequest(id: string): Promise<StoredRequest | null> {
	if (!entryIdSchema.safeParse(id).success) {
		return null;
	}
	const { ToolRequest } = await connectedDb();
	return (await ToolRequest.findById(id).lean()) as StoredRequest | null;
}

async function audit(
	actor: Actor,
	action: QueueAction,
	id: string,
	meta: Record<string, unknown>
) {
	const { AuditLog } = await connectedDb();
	await AuditLog.create({
		actorId: actor.id,
		action: `tool-request.${action}`,
		targetId: id,
		meta,
	});
}

// GET /tool-requests/admin: every request with who sent it. Fast-track
// requests that still wait come first, the one paid longest ago on top,
// then every other request, newest first.
queue.get("/", async (c) => {
	const { ToolRequest, User } = await connectedDb();
	const fastTrack = await ToolRequest.find(WAITING_FAST_TRACK)
		.sort({ priorityPaidAt: 1 })
		.limit(ADMIN_LIST_LIMIT)
		.lean();
	const rest =
		fastTrack.length < ADMIN_LIST_LIMIT
			? await ToolRequest.find({ $nor: [WAITING_FAST_TRACK] })
					.sort({ createdAt: -1 })
					.limit(ADMIN_LIST_LIMIT - fastTrack.length)
					.lean()
			: [];
	const rows = [...fastTrack, ...rest] as { userId?: string }[];
	const userIds = [
		...new Set(
			rows
				.map((row) => row.userId)
				.filter(
					(id): id is string => typeof id === "string" && OBJECT_ID.test(id)
				)
		),
	];
	const users = userIds.length
		? ((await User.find({ _id: { $in: userIds } })
				.select("name email")
				.lean()) as { _id: unknown; email?: string; name?: string }[])
		: [];
	const byId = new Map(
		users.map((user) => [
			String(user._id),
			{ name: user.name ?? "", email: user.email ?? "" },
		])
	);
	return c.json(
		rows.map((row) => ({
			...row,
			requester: (row.userId && byId.get(row.userId)) || null,
		}))
	);
});

// POST /tool-requests/admin/:id/draft: an admin's edit of the entry.
queue.post("/:id/draft", zValidator("json", draftInput), async (c) => {
	const id = c.req.param("id");
	const request = await loadRequest(id);
	if (!request) {
		return c.json(NOT_FOUND, 404);
	}
	const move = transition(request.status, "edit");
	if (!move.ok) {
		return c.json({ error: move.error }, 409);
	}
	const draft = c.req.valid("json");
	const { ToolRequest } = await connectedDb();
	await ToolRequest.updateOne(
		{ _id: id, status: { $in: OPEN_STATUSES } },
		{ $set: { draft, draftSource: "admin" } }
	);
	await audit(c.get("user") as Actor, "edit", id, { name: draft.name });
	return c.json({ ok: true, draft });
});

const approveInput = z.object({
	draft: draftInput.optional(),
	// Add it even though a listed entry looks the same.
	force: z.boolean().optional(),
});

/** Entries of `kind` whose slug starts with the draft's slug. */
async function takenSlugs(kind: string, name: string): Promise<Set<string>> {
	const { Entry } = await connectedDb();
	const root = slugify(name) || "entry";
	const rows = (await Entry.find({
		kind,
		slug: new RegExp(`^${root}(-\\d+)?$`),
	})
		.select("slug")
		.lean()) as unknown as { slug: string }[];
	return new Set(rows.map((row) => row.slug));
}

/**
 * Puts the approved draft live: republishes the entry an earlier approval
 * of this request made (an undo archived it), else creates one.
 */
async function publishEntry(
	id: string,
	request: StoredRequest,
	draft: ToolRequestDraft
): Promise<{ entryId: string; kind: string; name: string; slug: string }> {
	const { Entry } = await connectedDb();
	const now = new Date();
	const ref = `tool-request:${id}`;
	const earlier = (await Entry.findOne({ "source.ref": ref })
		.select("slug kind")
		.lean()) as { _id: unknown; kind: string; slug: string } | null;
	if (earlier && earlier.kind === draft.kind) {
		const values = approvalEntry(
			draft,
			{ id, ogImage: request.ogImage },
			earlier.slug,
			now
		);
		await Entry.updateOne({ _id: earlier._id }, { $set: values });
		return {
			entryId: String(earlier._id),
			kind: draft.kind,
			name: draft.name,
			slug: earlier.slug,
		};
	}
	for (let attempt = 0; ; attempt++) {
		const slug = uniqueSlug(
			draft.name,
			await takenSlugs(draft.kind, draft.name)
		);
		try {
			const entry = await Entry.create(
				approvalEntry(draft, { id, ogImage: request.ogImage }, slug, now)
			);
			return {
				entryId: String(entry._id),
				kind: draft.kind,
				name: draft.name,
				slug,
			};
		} catch (error) {
			// Another entry took the slug meanwhile: pick the next one.
			if ((error as { code?: number })?.code !== 11_000 || attempt >= 2) {
				throw error;
			}
		}
	}
}

// POST /tool-requests/admin/:id/approve: the entry goes live.
queue.post("/:id/approve", zValidator("json", approveInput), async (c) => {
	const id = c.req.param("id");
	const actor = c.get("user") as Actor;
	const request = await loadRequest(id);
	if (!request) {
		return c.json(NOT_FOUND, 404);
	}
	const move = transition(request.status, "approve");
	if (!move.ok) {
		return c.json({ error: move.error }, 409);
	}
	const body = c.req.valid("json");
	const checked = draftInput.safeParse(
		body.draft ?? request.draft ?? requestDraft(request)
	);
	if (!checked.success) {
		return c.json(
			{ error: "The entry needs a name, a tagline and a web address." },
			400
		);
	}
	const draft = checked.data;
	if (!body.force) {
		const listed = findDuplicate(
			await directoryCandidates({ name: draft.name, url: draft.homepageUrl }),
			{ name: draft.name, url: draft.homepageUrl }
		);
		if (listed) {
			return c.json(
				{ error: "This is already in the directory.", entry: listed },
				409
			);
		}
	}
	const { ToolRequest } = await connectedDb();
	// Claim the request first, so two admins cannot both add it.
	const claimed = await ToolRequest.findOneAndUpdate(
		{ _id: id, status: request.status },
		{
			$set: {
				status: "approved",
				draft,
				decidedAt: new Date(),
				decidedBy: actor.id,
			},
			$unset: { decisionSeenAt: 1 },
		}
	);
	if (!claimed) {
		return c.json({ error: "Someone else decided this request." }, 409);
	}
	let entry: Awaited<ReturnType<typeof publishEntry>>;
	try {
		entry = await publishEntry(id, request, draft);
	} catch (error) {
		await ToolRequest.updateOne(
			{ _id: id },
			{
				$set: { status: request.status },
				$unset: { decidedAt: 1, decidedBy: 1 },
			}
		);
		throw error;
	}
	await ToolRequest.updateOne(
		{ _id: id },
		{
			$set: {
				entry,
				...(body.draft ? { draftSource: "admin" } : {}),
			},
			$unset: { rejectionReason: 1 },
		}
	);
	await audit(actor, "approve", id, {
		from: request.status,
		to: "approved",
		entryId: entry.entryId,
	});
	notifyEntriesPublished([entry.entryId]).catch(() => {
		/* fire-and-forget, off unless INDEXNOW_ENABLED */
	});
	indexPublishedEntry(entry.entryId).catch(() => {
		/* fire-and-forget, a failure is logged there */
	});
	tellRequester({
		deciderId: actor.id,
		entry,
		name: entry.name,
		requestId: id,
		userId: request.userId,
	});
	return c.json({ ok: true, entry });
});

// POST /tool-requests/admin/:id/reject: the requester sees the reason.
queue.post("/:id/reject", zValidator("json", rejectInput), async (c) => {
	const id = c.req.param("id");
	const actor = c.get("user") as Actor;
	const request = await loadRequest(id);
	if (!request) {
		return c.json(NOT_FOUND, 404);
	}
	const move = transition(request.status, "reject");
	if (!move.ok) {
		return c.json({ error: move.error }, 409);
	}
	const { reason } = c.req.valid("json");
	const { ToolRequest } = await connectedDb();
	const updated = await ToolRequest.findOneAndUpdate(
		{ _id: id, status: request.status },
		{
			$set: {
				status: "rejected",
				rejectionReason: reason,
				decidedAt: new Date(),
				decidedBy: actor.id,
			},
			$unset: { decisionSeenAt: 1 },
		}
	);
	if (!updated) {
		return c.json({ error: "Someone else decided this request." }, 409);
	}
	await audit(actor, "reject", id, {
		from: request.status,
		to: "rejected",
		reason,
	});
	tellRequester({
		deciderId: actor.id,
		entry: null,
		name: request.name || request.ogTitle || request.url,
		reason,
		requestId: id,
		userId: request.userId,
	});
	return c.json({ ok: true });
});

// POST /tool-requests/admin/:id/reopen: undo a decision. An approval's
// entry is archived; approving again republishes it.
queue.post("/:id/reopen", async (c) => {
	const id = c.req.param("id");
	const actor = c.get("user") as Actor;
	const request = await loadRequest(id);
	if (!request) {
		return c.json(NOT_FOUND, 404);
	}
	const move = transition(request.status, "reopen");
	if (!move.ok) {
		return c.json({ error: move.error }, 409);
	}
	const { Entry, ToolRequest } = await connectedDb();
	const updated = await ToolRequest.findOneAndUpdate(
		{ _id: id, status: request.status },
		{
			$set: { status: "pending" },
			$unset: {
				decidedAt: 1,
				decidedBy: 1,
				decisionSeenAt: 1,
				entry: 1,
				rejectionReason: 1,
			},
		}
	);
	if (!updated) {
		return c.json({ error: "Someone else changed this request." }, 409);
	}
	const entryId = request.entry?.entryId;
	if (request.status === "approved" && entryId && OBJECT_ID.test(entryId)) {
		await Entry.updateOne(
			{ _id: entryId, "source.ref": `tool-request:${id}` },
			{ $set: { status: "archived" } }
		);
	}
	await audit(actor, "reopen", id, {
		from: request.status,
		to: "pending",
		...(entryId ? { entryId } : {}),
	});
	return c.json({ ok: true });
});

// POST /tool-requests/admin/:id/ai-review: run the AI check again. It
// counts toward the daily cap like any other check.
queue.post("/:id/ai-review", async (c) => {
	const id = c.req.param("id");
	const request = await loadRequest(id);
	if (!request) {
		return c.json(NOT_FOUND, 404);
	}
	if (request.status !== "pending") {
		return c.json({ error: "Only waiting requests get an AI check." }, 409);
	}
	const outcome = await reviewNow(id);
	const { ToolRequest } = await connectedDb();
	const fresh = await ToolRequest.findById(id)
		.select("aiReview draft draftSource match")
		.lean();
	return c.json({ ok: true, outcome, request: fresh });
});

export { queue as toolRequestQueue };
