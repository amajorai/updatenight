// The build events, as an admin sees and edits them.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import type { BuildEventRecord } from "@updatenight/db";
import { Hono } from "hono";
import {
	adminEventPatchSchema,
	eventInputSchema,
} from "../lib/community-schemas.ts";
import type { AppEnv } from "../types.ts";

function adminEventDto(event: BuildEventRecord) {
	return {
		description: event.description,
		endsAt: event.endsAt,
		id: event._id.toString(),
		location: event.location,
		mode: event.mode,
		organizerHandle: event.organizerHandle,
		organizerName: event.organizerName,
		participantCount: event.participantIds.length,
		prize: event.prize,
		registrationUrl: event.registrationUrl,
		startsAt: event.startsAt,
		status: event.status,
		tags: event.tags,
		title: event.title,
		type: event.type,
	};
}

const buildEventIdPattern = /^[a-f\d]{24}$/i;

const admin = new Hono<AppEnv>();

admin.get("/events", async (c) => {
	const { BuildEvent } = await import("@updatenight/db");
	const events = await BuildEvent.find({})
		.sort({ createdAt: -1 })
		.lean<BuildEventRecord[]>();
	return c.json(events.map(adminEventDto));
});

admin.post("/events", zValidator("json", eventInputSchema), async (c) => {
	const { AuditLog, BuildEvent } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const input = c.req.valid("json");
	if (new Date(input.startsAt) < new Date()) {
		return c.json({ error: "Start time must be in the future." }, 400);
	}

	const event = await BuildEvent.create({
		...input,
		organizerId: "updatenight",
		organizerHandle: "updatenight",
		organizerName: "Update Night",
		ownerPublic: true,
		startsAt: new Date(input.startsAt),
		endsAt: new Date(input.endsAt),
		status: "published",
	});
	await AuditLog.create({
		actorId: user.id,
		action: "event.create",
		targetId: event._id.toString(),
		meta: { organizer: "updatenight", type: event.type },
	});
	return c.json({ id: event._id.toString() }, 201);
});

admin.patch(
	"/events/:eventId",
	zValidator("json", adminEventPatchSchema),
	async (c) => {
		const eventId = c.req.param("eventId");
		if (!buildEventIdPattern.test(eventId)) {
			return c.json({ error: "Event not found." }, 404);
		}

		const { AuditLog, BuildEvent } = await import("@updatenight/db");
		const user = c.get("user") as { id: string };
		const current = await BuildEvent.findById(
			eventId
		).lean<BuildEventRecord | null>();
		if (!current) {
			return c.json({ error: "Event not found." }, 404);
		}

		const patch = c.req.valid("json");
		const parsedEvent = eventInputSchema.safeParse({
			description: patch.description ?? current.description,
			endsAt: patch.endsAt ?? current.endsAt.toISOString(),
			location: patch.location ?? current.location,
			mode: patch.mode ?? current.mode,
			prize: patch.prize ?? current.prize,
			registrationUrl:
				patch.registrationUrl === ""
					? undefined
					: (patch.registrationUrl ?? current.registrationUrl),
			startsAt: patch.startsAt ?? current.startsAt.toISOString(),
			tags: patch.tags ?? current.tags,
			title: patch.title ?? current.title,
			type: patch.type ?? current.type,
		});
		if (!parsedEvent.success) {
			return c.json(
				{ error: parsedEvent.error.issues[0]?.message ?? "Invalid event." },
				400
			);
		}

		const { registrationUrl, ...eventValues } = parsedEvent.data;
		const updateValues = {
			...eventValues,
			...(patch.registrationUrl === "" ? {} : { registrationUrl }),
			endsAt: new Date(parsedEvent.data.endsAt),
			startsAt: new Date(parsedEvent.data.startsAt),
			status: patch.status ?? current.status,
		};

		const updateOptions = { new: true, runValidators: true } as const;
		const updatedEvent =
			patch.registrationUrl === ""
				? await BuildEvent.findByIdAndUpdate(
						eventId,
						{ $set: updateValues, $unset: { registrationUrl: 1 } },
						updateOptions
					).lean<BuildEventRecord | null>()
				: await BuildEvent.findByIdAndUpdate(
						eventId,
						{ $set: updateValues },
						updateOptions
					).lean<BuildEventRecord | null>();
		if (!updatedEvent) {
			return c.json({ error: "Event not found." }, 404);
		}

		await AuditLog.create({
			actorId: user.id,
			action: "event.update",
			targetId: updatedEvent._id.toString(),
			meta: { status: updatedEvent.status, type: updatedEvent.type },
		});
		return c.json(adminEventDto(updatedEvent));
	}
);

export { admin as adminEvents };
