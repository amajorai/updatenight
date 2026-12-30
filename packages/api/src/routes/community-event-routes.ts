import { zValidator } from "@hono/zod-validator";
import type { BuildEventRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { z } from "zod";
import {
	eventInputSchema,
	eventQuerySchema,
} from "../lib/community-schemas.ts";
import { anyFieldContains } from "../lib/keyword-search.ts";
import { findPage } from "../lib/paged-find.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicEvent } from "./community-public-shapes.ts";
import { LISTED, publicProfileOf } from "./community-visibility.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Build event routes. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

/**
 * What `POST /events` takes: the event, with the key the form made for this
 * sending. Sending the same key again answers with the event it already made.
 */
const sentEventInputSchema = eventInputSchema.and(
	z.object({ eventKey: z.uuid().optional() })
);

/** The id of the event that an earlier try of the same sending made, if any. */
async function eventOfSending(
	organizerId: string,
	eventKey: string | undefined
): Promise<string | null> {
	if (!eventKey) {
		return null;
	}
	const { BuildEvent } = await import("@updatenight/db");
	const event = await BuildEvent.findOne({ eventKey, organizerId })
		.select("_id")
		.lean<Pick<BuildEventRecord, "_id"> | null>();
	return event ? event._id.toString() : null;
}

/**
 * Adds or removes a participant on a listed event that also matches `match`.
 * Answers the new participant count, or null when no event matched.
 */
async function changeParticipants(
	eventId: string,
	match: Record<string, unknown>,
	update: Record<string, unknown>
): Promise<number | null> {
	const { BuildEvent } = await import("@updatenight/db");
	const event = await BuildEvent.findOneAndUpdate(
		{ _id: eventId, ...LISTED, ...match },
		update,
		{ new: true }
	)
		.select("participantIds")
		.lean<Pick<BuildEventRecord, "participantIds"> | null>();
	return event ? event.participantIds.length : null;
}

community.get("/events", zValidator("query", eventQuerySchema), async (c) => {
	const { limit, page, q, type, window } = c.req.valid("query");
	const { BuildEvent } = await import("@updatenight/db");
	const filter: Record<string, unknown> = { ...LISTED };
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
		filter.$or = anyFieldContains(q, ["title", "description", "tags"]);
	}

	const found = await findPage<BuildEventRecord>(
		BuildEvent,
		filter,
		window === "past" ? { startsAt: -1 } : { startsAt: 1 },
		{ limit, page }
	);
	const viewer = c.get("user");
	return c.json({
		...found,
		items: found.items.map((event) => publicEvent(event, viewer?.id)),
	});
});

community.get("/events/:eventId", async (c) => {
	const eventId = c.req.param("eventId");
	if (!isObjectId(eventId)) {
		return c.json({ error: "Event not found." }, 404);
	}

	const { BuildEvent } = await import("@updatenight/db");
	const event = await BuildEvent.findOne({
		_id: eventId,
		...LISTED,
	}).lean<BuildEventRecord | null>();
	if (!event) {
		return c.json({ error: "Event not found." }, 404);
	}
	return c.json(publicEvent(event, c.get("user")?.id));
});

community.post(
	"/events",
	requireUserMiddleware(),
	zValidator("json", sentEventInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const input = c.req.valid("json");
		const earlier = await eventOfSending(user.id, input.eventKey);
		if (earlier) {
			return c.json({ id: earlier }, 200);
		}
		if (new Date(input.startsAt) < new Date()) {
			return c.json({ error: "Start time must be in the future." }, 400);
		}

		const { BuildEvent } = await import("@updatenight/db");
		const profile = await publicProfileOf(user.id);
		if (!profile) {
			return c.json({ error: "Create a public profile before hosting." }, 409);
		}
		if (await overWriteBudget("event", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		try {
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
		} catch (error) {
			// Two tries at once: the other one has the event.
			const first = isDuplicateKeyError(error)
				? await eventOfSending(user.id, input.eventKey)
				: null;
			if (first) {
				return c.json({ id: first }, 200);
			}
			throw error;
		}
	}
);

community.post("/events/:eventId/join", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const eventId = c.req.param("eventId");
	if (!isObjectId(eventId)) {
		return c.json({ error: "Event not found." }, 404);
	}

	const participantCount = await changeParticipants(
		eventId,
		{ endsAt: { $gte: new Date() } },
		{ $addToSet: { participantIds: user.id } }
	);
	if (participantCount === null) {
		return c.json({ error: "Registration is closed." }, 409);
	}
	return c.json({ participantCount, joined: true });
});

community.post("/events/:eventId/leave", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const eventId = c.req.param("eventId");
	if (!isObjectId(eventId)) {
		return c.json({ error: "Event not found." }, 404);
	}

	const participantCount = await changeParticipants(
		eventId,
		{ participantIds: user.id },
		{ $pull: { participantIds: user.id } }
	);
	if (participantCount === null) {
		return c.json(
			{ error: "Event not found or registration already removed." },
			404
		);
	}
	return c.json({ participantCount, joined: false });
});

export { community as communityEventRoutes };
