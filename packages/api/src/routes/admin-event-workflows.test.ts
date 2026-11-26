import { describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

interface StoredEvent {
	_id: { toString: () => string };
	description: string;
	endsAt: Date;
	location: string;
	mode: string;
	organizerHandle: string;
	organizerId: string;
	organizerName: string;
	ownerPublic: boolean;
	participantIds: string[];
	prize: string;
	registrationUrl: string | undefined;
	startsAt: Date;
	status: string;
	tags: string[];
	title: string;
	type: string;
}

interface AuditEntry {
	action: string;
	actorId: string;
	meta?: Record<string, unknown>;
	targetId: string;
}

interface UpdateOperation {
	$set?: Record<string, unknown>;
	$unset?: Record<string, unknown>;
}

const eventId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const events: StoredEvent[] = [];
const auditEntries: AuditEntry[] = [];

function toStoredEvent(input: Record<string, unknown>): StoredEvent {
	return {
		description: String(input.description),
		endsAt: new Date(String(input.endsAt)),
		_id: { toString: () => eventId },
		location: String(input.location),
		mode: String(input.mode),
		organizerHandle: String(input.organizerHandle),
		organizerId: String(input.organizerId),
		organizerName: String(input.organizerName),
		ownerPublic: input.ownerPublic === true,
		participantIds: [],
		prize: String(input.prize),
		registrationUrl:
			typeof input.registrationUrl === "string"
				? input.registrationUrl
				: undefined,
		startsAt: new Date(String(input.startsAt)),
		status: String(input.status),
		tags: Array.isArray(input.tags)
			? input.tags.filter((tag): tag is string => typeof tag === "string")
			: [],
		title: String(input.title),
		type: String(input.type),
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toUpdateOperation(value: unknown): UpdateOperation | null {
	if (!isRecord(value)) {
		return null;
	}
	const set = isRecord(value.$set) ? value.$set : undefined;
	const unset = isRecord(value.$unset) ? value.$unset : undefined;
	return { $set: set, $unset: unset };
}

const buildEventModel = {
	create: mock((input: Record<string, unknown>) => {
		const event = toStoredEvent(input);
		events.push(event);
		return event;
	}),
	find: mock(() => ({
		sort: mock(() => ({ lean: mock(() => [...events]) })),
	})),
	findById: mock((id: string) => ({
		lean: mock(
			() => events.find((event) => event._id.toString() === id) ?? null
		),
	})),
	findByIdAndUpdate: mock((id: string, operation: unknown) => ({
		lean: mock(() => {
			const event = events.find((item) => item._id.toString() === id);
			const update = toUpdateOperation(operation);
			if (!(event && update)) {
				return null;
			}
			Object.assign(event, update.$set ?? {});
			for (const key of Object.keys(update.$unset ?? {})) {
				if (key === "registrationUrl") {
					event.registrationUrl = undefined;
				}
			}
			return event;
		}),
	})),
};

const auditLogModel = {
	create: mock((entry: AuditEntry) => {
		auditEntries.push(entry);
		return entry;
	}),
};

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("@updatenight/db", () => ({
	AuditLog: auditLogModel,
	BuildEvent: buildEventModel,
}));

const { admin } = await import("./admin.ts");

function adminAppForRole(role: string | undefined) {
	const app = new Hono<AppEnv>();
	app.use("*", async (context, next) => {
		context.set(
			"user",
			role ? { id: "admin-test-user", email: "admin@example.test", role } : null
		);
		await next();
	});
	app.route("/admin", admin);
	return app;
}

function validEventInput(overrides: Record<string, unknown> = {}) {
	const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
	const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
	return {
		description: "Build something useful with a small team.",
		endsAt: endsAt.toISOString(),
		location: "Online",
		mode: "online",
		prize: "",
		startsAt: startsAt.toISOString(),
		tags: ["build", "tools"],
		title: "Community build night",
		type: "challenge",
		...overrides,
	};
}

describe("admin event API workflows", () => {
	it("denies editors before reading or changing events", async () => {
		events.length = 0;
		auditEntries.length = 0;
		const response = await adminAppForRole("editor").request("/admin/events", {
			method: "GET",
		});

		expect(response.status).toBe(403);
		expect(buildEventModel.find).not.toHaveBeenCalled();
	});

	it("creates, lists, cancels, restores, and clears an event with audit records", async () => {
		events.length = 0;
		auditEntries.length = 0;
		const app = adminAppForRole("admin");
		const createResponse = await app.request("/admin/events", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(
				validEventInput({ registrationUrl: "https://event.test/rsvp" })
			),
		});

		expect(createResponse.status).toBe(201);
		expect(await createResponse.json()).toEqual({ id: eventId });
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({
			organizerId: "updatenight",
			organizerHandle: "updatenight",
			ownerPublic: true,
			status: "published",
			title: "Community build night",
		});
		expect(auditEntries[0]).toMatchObject({
			action: "event.create",
			actorId: "admin-test-user",
			targetId: eventId,
		});

		const listResponse = await app.request("/admin/events");
		expect(listResponse.status).toBe(200);
		expect(await listResponse.json()).toMatchObject([
			{ id: eventId, title: "Community build night", participantCount: 0 },
		]);

		const cancelResponse = await app.request(`/admin/events/${eventId}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ status: "cancelled" }),
		});
		expect(cancelResponse.status).toBe(200);
		expect((await cancelResponse.json()).status).toBe("cancelled");
		expect(events[0]?.status).toBe("cancelled");

		const restoreResponse = await app.request(`/admin/events/${eventId}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ status: "published", registrationUrl: "" }),
		});
		expect(restoreResponse.status).toBe(200);
		expect((await restoreResponse.json()).status).toBe("published");
		expect(events[0]?.status).toBe("published");
		expect(events[0]?.registrationUrl).toBeUndefined();
		expect(auditEntries.map((entry) => entry.action)).toEqual([
			"event.create",
			"event.update",
			"event.update",
		]);
	});

	it("rejects past dates and malformed event IDs without writing records", async () => {
		events.length = 0;
		auditEntries.length = 0;
		const app = adminAppForRole("admin");
		const invalidDateResponse = await app.request("/admin/events", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(
				validEventInput({ startsAt: "2000-01-01T00:00:00.000Z" })
			),
		});

		expect(invalidDateResponse.status).toBe(400);
		expect(await invalidDateResponse.json()).toEqual({
			error: "Start time must be in the future.",
		});
		expect(events).toHaveLength(0);
		expect(auditEntries).toHaveLength(0);

		const malformedIdResponse = await app.request(
			"/admin/events/not-an-object-id",
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: "cancelled" }),
			}
		);
		expect(malformedIdResponse.status).toBe(404);
		expect(events).toHaveLength(0);
		expect(auditEntries).toHaveLength(0);
	});
});
