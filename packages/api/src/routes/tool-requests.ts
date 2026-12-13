import { zValidator } from "@hono/zod-validator";
import { fetchPreview, previewMetadata } from "@updatenight/api/preview";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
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

const TITLE_REGEX = /<title[^>]*>([^<]+)<\/title>/i;
const HTML_ENTITIES: Record<string, string> = {
	"&amp;": "&",
	"&apos;": "'",
	"&#39;": "'",
	"&gt;": ">",
	"&lt;": "<",
	"&quot;": '"',
};
const HTML_ENTITY_PATTERN = /&(amp|apos|#39|gt|lt|quot);/gi;

function decodeHtmlEntities(value: string): string {
	return value.replace(
		HTML_ENTITY_PATTERN,
		(entity) => HTML_ENTITIES[entity.toLowerCase()] ?? entity
	);
}

// POST /tool-requests/og-preview — public, scrape OG data from URL
toolRequests.post(
	"/og-preview",
	zValidator("json", z.object({ url: z.string().url() })),
	async (c) => {
		const { url } = c.req.valid("json");
		try {
			const html = await fetchPreview(url);

			function getMeta(property: string): string | null {
				const byProperty = html.match(
					new RegExp(
						`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`,
						"i"
					)
				);
				if (byProperty?.[1]) {
					return byProperty[1];
				}
				const reverse = html.match(
					new RegExp(
						`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`,
						"i"
					)
				);
				return reverse?.[1] ?? null;
			}

			function getMetaName(name: string): string | null {
				const byName = html.match(
					new RegExp(
						`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`,
						"i"
					)
				);
				if (byName?.[1]) {
					return byName[1];
				}
				const reverse = html.match(
					new RegExp(
						`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`,
						"i"
					)
				);
				return reverse?.[1] ?? null;
			}

			const ogTitle =
				getMeta("og:title") ??
				getMeta("twitter:title") ??
				html.match(TITLE_REGEX)?.[1]?.trim() ??
				null;
			const ogDescription =
				getMeta("og:description") ??
				getMeta("twitter:description") ??
				getMetaName("description") ??
				null;
			const ogImage =
				getMeta("og:image") ?? getMeta("twitter:image:src") ?? null;

			// Decode entities first so the bounded metadata normalizer validates
			// the same values the client will receive.
			return c.json(
				previewMetadata(url, {
					ogTitle: ogTitle ? decodeHtmlEntities(ogTitle) : null,
					ogDescription: ogDescription
						? decodeHtmlEntities(ogDescription)
						: null,
					ogImage: ogImage ? decodeHtmlEntities(ogImage) : null,
				})
			);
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
			"url name kind ogTitle status priority priorityPaidAt createdAt decidedAt entry rejectionReason"
		)
		.sort({ createdAt: -1 })
		.limit(100)
		.lean();
	return c.json(requests);
});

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

// POST /tool-requests/admin/:id/reviewed
toolRequests.post("/admin/:id/reviewed", async (c) => {
	const { ToolRequest } = await import("@updatenight/db");
	await ToolRequest.findByIdAndUpdate(c.req.param("id"), {
		status: "reviewed",
	});
	return c.json({ ok: true });
});

// POST /tool-requests/admin/bulk-reviewed
toolRequests.post(
	"/admin/bulk-reviewed",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { ids } = c.req.valid("json");
		const { ToolRequest } = await import("@updatenight/db");
		await ToolRequest.updateMany(
			{ _id: { $in: ids } },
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
