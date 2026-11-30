import { zValidator } from "@hono/zod-validator";
import type { BuildEventRecord, BuilderProfileRecord } from "@updatenight/db";
import { Hono } from "hono";
import {
	eventInputSchema,
	eventQuerySchema,
} from "../lib/community-schemas.ts";
import { escapeRegex } from "../lib/keyword-search.ts";
import { isObjectId } from "../lib/object-id.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import {
	publicEvent,
} from "./community-public-shapes.ts";
import {
	overWriteBudget,
	TOO_MANY_WRITES,
} from "./community-write-budget.ts";

// Build event routes. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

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
	if (!isObjectId(eventId)) {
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
	if (!isObjectId(eventId)) {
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
	if (!isObjectId(eventId)) {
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

export { community as communityEventRoutes };
