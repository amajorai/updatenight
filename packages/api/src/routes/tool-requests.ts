import { zValidator } from "@hono/zod-validator";
import { fetchPreview } from "@updatenight/api/preview";
import type { OwnToolRequestCount } from "@updatenight/types/tool-request";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { pagePreview } from "../lib/page-preview.ts";
import {
	admitFastTrackCheckout,
	entryIdSchema,
	PublicWriteLimitError,
	submitPublicTool,
	toolRequestInput,
} from "../lib/public-writes.ts";
import {
	checkDuplicate,
	type DuplicateCheck,
} from "../lib/tool-request-dedupe.ts";
import { scheduleReview } from "../lib/tool-request-review-run.ts";
import {
	requireRoleMiddleware,
	requireUserMiddleware,
} from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { toolRequestQueue } from "./tool-request-queue.ts";

const toolRequests = new Hono<AppEnv>();

// POST /tool-requests/og-preview — public, scrape OG data from URL
toolRequests.post(
	"/og-preview",
	zValidator("json", z.object({ url: z.string().url() })),
	async (c) => {
		const { url } = c.req.valid("json");
		try {
			return c.json(pagePreview(url, await fetchPreview(url)));
		} catch {
			return c.json({ ogTitle: null, ogDescription: null, ogImage: null });
		}
	}
);

/** Why a link cannot be asked for again, as the requester reads it. */
function duplicateAnswer(repeat: Exclude<DuplicateCheck, { kind: "new" }>) {
	if (repeat.kind === "listed") {
		return {
			error: "This is already in the directory.",
			reason: "listed",
			entry: repeat.entry,
		};
	}
	if (repeat.kind === "held") {
		// No entry: a draft has no page to link to.
		return {
			error: "This tool is already waiting for review.",
			reason: "requested",
		};
	}
	return {
		error: repeat.own
			? "You already asked for this link. It is waiting for review."
			: "Someone already asked for this link. It is waiting for review.",
		reason: "requested",
	};
}

// POST /tool-requests — submit a tool request (authenticated)
toolRequests.post(
	"/",
	requireUserMiddleware(),
	zValidator("json", toolRequestInput),
	async (c) => {
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		// One request per link: a listed entry or a waiting request answers
		// 409 and stores nothing.
		const repeat = await checkDuplicate(body, user.id);
		if (repeat.kind !== "new") {
			return c.json(duplicateAnswer(repeat), 409);
		}
		let created: { _id?: unknown } | null;
		try {
			created = await submitPublicTool(body, user.id);
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				return c.json({ error: error.message }, 429);
			}
			throw error;
		}
		// The id lets the submitter buy a fast-track review for this request.
		const id = created?._id == null ? undefined : String(created._id);
		if (id) {
			// The AI check runs after the answer. Without a model it marks the
			// request as not reviewed; it never fails the submit.
			scheduleReview(id);
		}
		return c.json(id ? { ok: true, id } : { ok: true }, 201);
	}
);

// GET /tool-requests/mine — the caller's own requests, newest first
toolRequests.get("/mine", requireUserMiddleware(), async (c) => {
	const user = c.get("user") as { id: string };
	const { ToolRequest } = await import("@updatenight/db");
	const requests = await ToolRequest.find({ userId: user.id })
		.select(
			"url name kind ogTitle status priority priorityPaidAt createdAt decidedAt decisionSeenAt entry rejectionReason"
		)
		.sort({ createdAt: -1 })
		.limit(100)
		.lean();
	return c.json(requests);
});

// An answer the requester has not opened yet.
const DECIDED = { $in: ["approved", "rejected"] };

// GET /tool-requests/mine/new: how many of the caller's requests have an
// answer they have not seen, and how many they sent, for the account menu.
toolRequests.get("/mine/new", requireUserMiddleware(), async (c) => {
	const user = c.get("user") as { id: string };
	const { ToolRequest } = await import("@updatenight/db");
	const [decided, total] = await Promise.all([
		ToolRequest.countDocuments({
			decisionSeenAt: null,
			status: DECIDED,
			userId: user.id,
		}),
		ToolRequest.countDocuments({ userId: user.id }),
	]);
	const count: OwnToolRequestCount = { decided, total };
	return c.json(count);
});

// POST /tool-requests/mine/seen: the caller has read these answers.
toolRequests.post(
	"/mine/seen",
	requireUserMiddleware(),
	zValidator("json", z.object({ ids: z.array(entryIdSchema).min(1).max(100) })),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { ids } = c.req.valid("json");
		const { ToolRequest } = await import("@updatenight/db");
		await ToolRequest.updateMany(
			{
				_id: { $in: ids },
				decisionSeenAt: null,
				status: DECIDED,
				userId: user.id,
			},
			{ $set: { decisionSeenAt: new Date() } }
		);
		return c.json({ ok: true });
	}
);

const FAST_TRACK_REFUSALS = {
	already_fast_tracked: "This request is already fast-tracked.",
	already_reviewed: "This request has already been reviewed.",
} as const;

// Fast-track review is an optional feature. While its Polar product or the
// Polar token is not set, the route is not served: it answers exactly like
// an unknown route, before the sign-in and origin checks, so nothing tells a
// client that it exists.
const fastTrackServed = createMiddleware<AppEnv>(async (c, next) => {
	const { fastTrackConfigured } = await import("@updatenight/payments");
	if (!fastTrackConfigured()) {
		return c.notFound();
	}
	await next();
});

// POST /tool-requests/:id/fast-track: the submitter buys a fast-track
// review. Signed-in, trusted origin, owner only. The body is not read: the
// product, the price and the priority flag are all decided on the server,
// and the flag is set by the billing webhook once the order is paid.
toolRequests.post(
	"/:id/fast-track",
	fastTrackServed,
	requireUserMiddleware(),
	async (c) => {
		const user = c.get("user") as { id: string };
		const id = c.req.param("id");
		if (!entryIdSchema.safeParse(id).success) {
			return c.json({ error: "Tool request not found" }, 404);
		}
		const {
			CheckoutNotConfiguredError,
			createFastTrackCheckout,
			FastTrackRefusedError,
		} = await import("@updatenight/payments");
		try {
			await admitFastTrackCheckout(user.id);
			return c.json(await createFastTrackCheckout(user.id, id));
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				return c.json({ error: error.message }, 429);
			}
			// The product was removed between the check and the checkout.
			if (error instanceof CheckoutNotConfiguredError) {
				return c.notFound();
			}
			if (error instanceof FastTrackRefusedError) {
				if (error.reason === "not_found") {
					return c.json({ error: "Tool request not found" }, 404);
				}
				return c.json(
					{ error: FAST_TRACK_REFUSALS[error.reason], reason: error.reason },
					409
				);
			}
			return c.json({ error: "Checkout failed" }, 502);
		}
	}
);

// Admin routes — guard all /admin/* paths
toolRequests.use(
	"/admin/*",
	requireUserMiddleware(),
	requireRoleMiddleware("admin")
);
toolRequests.use(
	"/admin",
	requireUserMiddleware(),
	requireRoleMiddleware("admin")
);

toolRequests.route("/admin", toolRequestQueue);

// "Reviewed" closes a request that waits. One that was approved or rejected
// keeps its decision until an admin undoes it.
const OPEN_STATUSES = ["pending", "reviewed"];

// POST /tool-requests/admin/:id/reviewed
toolRequests.post("/admin/:id/reviewed", async (c) => {
	const id = c.req.param("id");
	if (!entryIdSchema.safeParse(id).success) {
		return c.json({ error: "Tool request not found" }, 404);
	}
	const { ToolRequest } = await import("@updatenight/db");
	const { matchedCount } = await ToolRequest.updateOne(
		{ _id: id, status: { $in: OPEN_STATUSES } },
		{ $set: { status: "reviewed" } }
	);
	return matchedCount > 0
		? c.json({ ok: true })
		: c.json({ error: "This request is not waiting any more." }, 409);
});

// POST /tool-requests/admin/bulk-reviewed
toolRequests.post(
	"/admin/bulk-reviewed",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { ids } = c.req.valid("json");
		const { ToolRequest } = await import("@updatenight/db");
		await ToolRequest.updateMany(
			{ _id: { $in: ids }, status: { $in: OPEN_STATUSES } },
			{ $set: { status: "reviewed" } }
		);
		return c.json({ ok: true });
	}
);

// POST /tool-requests/admin/bulk-delete
toolRequests.post(
	"/admin/bulk-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { ids } = c.req.valid("json");
		const { ToolRequest } = await import("@updatenight/db");
		await ToolRequest.deleteMany({ _id: { $in: ids } });
		return c.json({ ok: true });
	}
);

export { toolRequests };
