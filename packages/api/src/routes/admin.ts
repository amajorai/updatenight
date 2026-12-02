import { zValidator } from "@hono/zod-validator";
import { auth } from "@updatenight/auth";
import type { BuildEventRecord } from "@updatenight/db";
import {
	buildComponentEntrySlug,
	isComponentSlug,
	isSafeComponentMediaUrl,
} from "@updatenight/types/component-library";
import {
	CATALOG_ENTRY_KINDS,
	COMPONENT_DEMO_IDS,
} from "@updatenight/types/entry";
import { Hono } from "hono";
import { z } from "zod";
import {
	adminEventPatchSchema,
	eventInputSchema,
} from "../lib/community-schemas.ts";
import {
	notifyEntriesPublished,
	notifyNewsPublished,
} from "../lib/indexnow-publish.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { adminAutoScrape } from "./admin-auto-scrape.ts";
import { adminDeals } from "./admin-deals.ts";
import { assertOrgMember } from "./organizations.ts";

const admin = new Hono<AppEnv>();

admin.use("*", requireRoleMiddleware("admin"));

const componentPreviewSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("demo"), demoId: z.enum(COMPONENT_DEMO_IDS) }),
	z.object({
		type: z.literal("image"),
		url: z
			.string()
			.url()
			.refine(isSafeComponentMediaUrl, "Preview media must use HTTPS"),
		background: z
			.string()
			.regex(/^#[0-9a-f]{6}$/i)
			.optional(),
	}),
	z.object({
		type: z.literal("video"),
		url: z
			.string()
			.url()
			.refine(isSafeComponentMediaUrl, "Preview media must use HTTPS"),
	}),
]);
const componentLibraryImportSchema = z.object({
	componentsUrl: z.string().url().max(2048),
	homepageUrl: z.string().url().max(2048).optional(),
	name: z.string().trim().min(1).max(120),
	repoUrl: z.string().url().max(2048).optional(),
});
const externalLinkSchema = z.string().url();
const entryBodySchema = z.object({
	gettingStarted: z.string().optional(),
	keyFeatures: z.array(z.string()).optional(),
	limitations: z.string().optional(),
	overview: z.string().optional(),
	useCases: z.string().optional(),
});

const entryFieldsSchema = {
	kind: z.enum(CATALOG_ENTRY_KINDS),
	slug: z.string().min(1),
	name: z.string().min(1),
	tagline: z.string().min(1),
	description: z.string().default(""),
	homepageUrl: externalLinkSchema,
	repoUrl: externalLinkSchema.optional(),
	docsUrl: externalLinkSchema.optional(),
	installSnippet: z.string().optional(),
	categories: z.array(z.string()).default([]),
	tags: z.array(z.string()).default([]),
	pricing: z
		.enum(["free", "freemium", "paid", "open-source", "unknown"])
		.default("unknown"),
	pricingNotes: z.string().optional(),
	discountCode: z.string().optional(),
	discountValue: z.string().optional(),
	screenshots: z.array(z.string()).default([]),
	ogImage: z.string().optional(),
	body: entryBodySchema.optional(),
	sponsored: z.boolean().default(false),
	featured: z.boolean().default(false),
	status: z.enum(["draft", "published", "archived"]).default("draft"),
	parentLibraryId: z
		.string()
		.regex(/^[a-f\d]{24}$/i)
		.optional(),
	componentSlug: z.string().optional(),
	componentPreview: componentPreviewSchema.optional(),
} satisfies z.ZodRawShape;

const entryCreateSchema = z
	.object(entryFieldsSchema)
	.superRefine((entry, ctx) => {
		for (const [field, url] of [
			["homepageUrl", entry.homepageUrl],
			["repoUrl", entry.repoUrl],
			["docsUrl", entry.docsUrl],
		] as const) {
			if (url && !isHttpLink(url)) {
				ctx.addIssue({
					code: "custom",
					message: "Links must use HTTP or HTTPS",
					path: [field],
				});
			}
		}
		if (
			(entry.kind === "component" || entry.kind === "component-library") &&
			!isSafeComponentMediaUrl(entry.homepageUrl)
		) {
			ctx.addIssue({
				code: "custom",
				message: "Component library links must use HTTPS",
				path: ["homepageUrl"],
			});
		}
		if (entry.kind !== "component") {
			return;
		}
		if (!entry.parentLibraryId) {
			ctx.addIssue({
				code: "custom",
				message: "Choose a component library",
				path: ["parentLibraryId"],
			});
		}
		if (!(entry.componentSlug && isComponentSlug(entry.componentSlug))) {
			ctx.addIssue({
				code: "custom",
				message: "Use a lowercase, URL-safe component slug",
				path: ["componentSlug"],
			});
		}
		if (!entry.componentPreview) {
			ctx.addIssue({
				code: "custom",
				message: "Add a live demo or preview media",
				path: ["componentPreview"],
			});
		}
	});

const entryPatchSchema = z
	.object({
		kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
		slug: z.string().min(1).optional(),
		name: z.string().min(1).optional(),
		tagline: z.string().optional(),
		description: z.string().optional(),
		homepageUrl: externalLinkSchema.optional(),
		repoUrl: externalLinkSchema.optional(),
		docsUrl: externalLinkSchema.optional(),
		installSnippet: z.string().optional(),
		categories: z.array(z.string()).optional(),
		tags: z.array(z.string()).optional(),
		pricing: z
			.enum(["free", "freemium", "paid", "open-source", "unknown"])
			.optional(),
		pricingNotes: z.string().optional(),
		discountCode: z.string().optional(),
		discountValue: z.string().optional(),
		screenshots: z.array(z.string()).optional(),
		ogImage: z.string().optional(),
		body: entryBodySchema.optional(),
		sponsored: z.boolean().optional(),
		featured: z.boolean().optional(),
		status: z.enum(["draft", "published", "archived"]).optional(),
		parentLibraryId: z
			.string()
			.regex(/^[a-f\d]{24}$/i)
			.optional(),
		componentSlug: z.string().optional(),
		componentPreview: componentPreviewSchema.optional(),
	})
	.superRefine((entry, ctx) => {
		for (const [field, url] of [
			["homepageUrl", entry.homepageUrl],
			["repoUrl", entry.repoUrl],
			["docsUrl", entry.docsUrl],
		] as const) {
			if (url && !isHttpLink(url)) {
				ctx.addIssue({
					code: "custom",
					message: "Links must use HTTP or HTTPS",
					path: [field],
				});
			}
		}
	});

function canChangeEntryKind(currentKind: string, nextKind: string): boolean {
	const isComponentKind = (kind: string) =>
		kind === "component" || kind === "component-library";
	return (
		currentKind === nextKind ||
		!(isComponentKind(currentKind) || isComponentKind(nextKind))
	);
}

function isHttpLink(value: string): boolean {
	try {
		const protocol = new URL(value).protocol;
		return protocol === "http:" || protocol === "https:";
	} catch {
		return false;
	}
}

admin.get("/entries", async (c) => {
	const { Entry } = await import("@updatenight/db");
	const status = c.req.query("status");
	const filter = status ? { status } : {};
	const entries = await Entry.find(filter)
		.sort({ createdAt: -1 })
		.limit(100)
		.populate("brandId", "name slug")
		.lean();
	return c.json(entries);
});

admin.post("/entries", zValidator("json", entryCreateSchema), async (c) => {
	const { Entry, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const body = c.req.valid("json");
	let entryValues: Record<string, unknown> = {
		...body,
		source: { kind: "manual" },
	};
	if (body.kind === "component") {
		const [parentLibrary] = await Entry.find({
			_id: body.parentLibraryId,
			kind: "component-library",
		})
			.select("_id slug status")
			.limit(1)
			.lean();
		if (!(parentLibrary && body.componentSlug)) {
			return c.json(
				{ error: "The selected component library was not found" },
				400
			);
		}
		if (body.status === "published" && parentLibrary.status !== "published") {
			return c.json(
				{ error: "Publish the component library before its components" },
				400
			);
		}
		const parentId = String(parentLibrary._id);
		entryValues = {
			...entryValues,
			slug: buildComponentEntrySlug(parentId, body.componentSlug),
			parentLibraryId: parentId,
			componentLibrarySlug: parentLibrary.slug,
		};
	}
	// biome-ignore lint/suspicious/noExplicitAny: mongoose create type
	let entry: any;
	try {
		entry = await Entry.create(entryValues);
	} catch (err: unknown) {
		if ((err as { code?: number })?.code === 11_000) {
			return c.json(
				{
					error:
						body.kind === "component"
							? "That slug already exists in this library"
							: "An entry with this kind and slug already exists",
				},
				409
			);
		}
		throw err;
	}
	await AuditLog.create({
		actorId: user.id,
		action: "entry.create",
		targetId: entry._id.toString(),
	});
	if (entry.status === "published") {
		notifyEntriesPublished([entry._id.toString()]).catch(() => {
			/* fire-and-forget, off unless INDEXNOW_ENABLED */
		});
		const { embedEntry } = await import("@updatenight/ai");
		embedEntry({ _id: entry._id.toString(), ...entry.toObject() }).catch(
			(embedErr) => {
				const msg =
					embedErr instanceof Error ? embedErr.message : String(embedErr);
				console.error(
					`[admin] embedEntry ${entry._id.toString()} failed:`,
					msg
				);
			}
		);
	}
	return c.json(entry, 201);
});

admin.patch("/entries/:id", zValidator("json", entryPatchSchema), async (c) => {
	const { Entry, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const body = c.req.valid("json");
	const existing = await Entry.findById(c.req.param("id"));
	if (!existing) {
		return c.json({ error: "Not found" }, 404);
	}
	const nextKind = body.kind ?? existing.kind;
	if (!canChangeEntryKind(existing.kind, nextKind)) {
		return c.json(
			{
				error:
					"Create a new entry to change between catalog and component kinds",
			},
			400
		);
	}

	const patch: Record<string, unknown> = { ...body };
	if (existing.kind === "component") {
		const parentLibraryId =
			body.parentLibraryId ?? existing.parentLibraryId?.toString();
		const componentSlug = body.componentSlug ?? existing.componentSlug;
		const componentPreview = body.componentPreview ?? existing.componentPreview;
		if (
			!(
				parentLibraryId &&
				componentSlug &&
				isComponentSlug(componentSlug) &&
				componentPreview
			)
		) {
			return c.json(
				{ error: "Component pages need a library, URL-safe slug, and preview" },
				400
			);
		}
		const [parentLibrary] = await Entry.find({
			_id: parentLibraryId,
			kind: "component-library",
		})
			.select("_id slug status")
			.limit(1)
			.lean();
		if (!parentLibrary) {
			return c.json(
				{ error: "The selected component library was not found" },
				400
			);
		}
		if (
			(body.status ?? existing.status) === "published" &&
			parentLibrary.status !== "published"
		) {
			return c.json(
				{ error: "Publish the component library before its components" },
				400
			);
		}
		const parentId = String(parentLibrary._id);
		patch.slug = buildComponentEntrySlug(parentId, componentSlug);
		patch.parentLibraryId = parentId;
		patch.componentLibrarySlug = parentLibrary.slug;
		patch.componentSlug = componentSlug;
	}

	const entry = await Entry.findByIdAndUpdate(
		c.req.param("id"),
		{ $set: patch },
		{ new: true }
	);
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	if (
		existing.kind === "component-library" &&
		body.slug &&
		body.slug !== existing.slug
	) {
		await Entry.updateMany(
			{ kind: "component", parentLibraryId: existing._id },
			{ $set: { componentLibrarySlug: body.slug } }
		);
	}
	await AuditLog.create({
		actorId: user.id,
		action: "entry.update",
		targetId: entry._id.toString(),
	});
	if (entry.status === "published") {
		notifyEntriesPublished([entry._id.toString()]).catch(() => {
			/* fire-and-forget, off unless INDEXNOW_ENABLED */
		});
		const { embedEntry } = await import("@updatenight/ai");
		embedEntry({ _id: entry._id.toString(), ...entry.toObject() }).catch(
			(embedErr) => {
				const msg =
					embedErr instanceof Error ? embedErr.message : String(embedErr);
				console.error(
					`[admin] embedEntry ${entry._id.toString()} failed:`,
					msg
				);
			}
		);
	}
	return c.json(entry);
});

admin.delete("/entries/:id", async (c) => {
	const { Entry, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const entry = await Entry.findByIdAndUpdate(
		c.req.param("id"),
		{ status: "archived" },
		{ new: true }
	);
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	if (entry.kind === "component-library") {
		await Entry.updateMany(
			{ kind: "component", parentLibraryId: entry._id },
			{ $set: { status: "archived" } }
		);
	}
	await AuditLog.create({
		actorId: user.id,
		action: "entry.archive",
		targetId: c.req.param("id"),
	});
	return c.json({ ok: true });
});

admin.delete("/entries/:id/hard", async (c) => {
	const { Entry, Save, Sponsorship, News, AuditLog } = await import(
		"@updatenight/db"
	);
	const user = c.get("user") as { id: string };
	const id = c.req.param("id");
	const entry = await Entry.findById(id);
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	const childIds =
		entry.kind === "component-library"
			? await Entry.find({
					kind: "component",
					parentLibraryId: entry._id,
				}).distinct("_id")
			: [];
	const deletedIds = [entry._id, ...childIds];
	await Promise.all([
		Entry.deleteMany({ _id: { $in: deletedIds } }),
		Save.deleteMany({ entryId: { $in: deletedIds } }),
		Sponsorship.deleteMany({ entryId: { $in: deletedIds } }),
		News.updateMany(
			{ entries: { $in: deletedIds } },
			{ $pull: { entries: { $in: deletedIds } } }
		),
	]);
	await AuditLog.create({
		actorId: user.id,
		action: "entry.delete",
		targetId: id,
	});
	return c.json({ ok: true });
});

admin.get("/news", async (c) => {
	const { News } = await import("@updatenight/db");
	const news = await News.find({}).sort({ createdAt: -1 }).limit(100).lean();
	return c.json(news);
});

admin.post("/news", async (c) => {
	const { News, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const body = await c.req.json();
	const item = await News.create({ ...body, ingestedAt: new Date() });
	await AuditLog.create({
		actorId: user.id,
		action: "news.create",
		targetId: item._id.toString(),
	});
	return c.json(item, 201);
});

admin.patch("/news/:id", async (c) => {
	const { News, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const body = await c.req.json();
	const item = await News.findByIdAndUpdate(c.req.param("id"), body, {
		new: true,
	});
	if (!item) {
		return c.json({ error: "Not found" }, 404);
	}
	await AuditLog.create({
		actorId: user.id,
		action: "news.update",
		targetId: item._id.toString(),
	});
	if (item.status === "published") {
		notifyNewsPublished().catch(() => {
			/* fire-and-forget, off unless INDEXNOW_ENABLED */
		});
	}
	return c.json(item);
});

admin.delete("/news/:id", async (c) => {
	const { News, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	await News.findByIdAndDelete(c.req.param("id"));
	await AuditLog.create({
		actorId: user.id,
		action: "news.delete",
		targetId: c.req.param("id"),
	});
	return c.json({ ok: true });
});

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

admin.get("/candidates", async (c) => {
	const { Candidate } = await import("@updatenight/db");
	const status = c.req.query("status") ?? "pending";
	const candidates = await Candidate.find({ status })
		.sort({ createdAt: -1 })
		.lean();
	return c.json(candidates);
});

admin.post("/candidates/:id/approve", async (c) => {
	const { Candidate, Entry, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const candidate = await Candidate.findById(c.req.param("id"));
	if (!candidate) {
		return c.json({ error: "Not found" }, 404);
	}
	const slug = candidate.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
	// biome-ignore lint/suspicious/noExplicitAny: rawData is untyped mixed
	const raw = (candidate.rawData as any) ?? {};
	// biome-ignore lint/suspicious/noExplicitAny: mongoose create type
	let entry: any = null;
	try {
		entry = await Entry.create({
			...raw,
			kind: candidate.kind,
			name: candidate.name,
			slug,
			tagline: candidate.tagline,
			homepageUrl: candidate.homepageUrl,
			status: "draft",
			source: { kind: raw.source?.kind ?? "manual" },
		});
	} catch (err: unknown) {
		if ((err as { code?: number })?.code === 11_000) {
			return c.json(
				{ error: "An entry with this kind and slug already exists" },
				409
			);
		}
		throw err;
	}
	candidate.status = "approved";
	await candidate.save();
	await AuditLog.create({
		actorId: user.id,
		action: "candidate.approve",
		targetId: candidate._id.toString(),
		meta: { entryId: entry._id },
	});
	return c.json(entry, 201);
});

admin.post("/candidates/:id/reject", async (c) => {
	const { Candidate, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const body = await c.req.json().catch(() => ({}));
	const candidate = await Candidate.findByIdAndUpdate(
		c.req.param("id"),
		{ status: "rejected", rejectionReason: body.reason },
		{ new: true }
	);
	if (!candidate) {
		return c.json({ error: "Not found" }, 404);
	}
	await AuditLog.create({
		actorId: user.id,
		action: "candidate.reject",
		targetId: candidate._id.toString(),
	});
	return c.json(candidate);
});

admin.get("/jobs/:id", async (c) => {
	const { ScrapeJob } = await import("@updatenight/db");
	const id = c.req.param("id");
	if (!ScrapeJob.base.isValidObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const job = await ScrapeJob.findById(id).lean();
	if (!job) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(job);
});

admin.get("/scrape/status", async (c) => {
	const { Entry, News, Candidate, RawSource, ScrapeJob } = await import(
		"@updatenight/db"
	);

	const [rawSourceStats, candidateStats, entryStats, newsStats, recentJobs] =
		await Promise.all([
			RawSource.aggregate([
				{
					$group: {
						_id: { kind: "$kind", processed: "$processed" },
						count: { $sum: 1 },
					},
				},
			]),
			Candidate.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			Entry.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			News.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
			ScrapeJob.find({}).sort({ createdAt: -1 }).limit(10).lean(),
		]);

	const byKind: Record<string, { processed: number; unprocessed: number }> = {};
	for (const row of rawSourceStats) {
		const kind = row._id.kind as string;
		if (!byKind[kind]) {
			byKind[kind] = { processed: 0, unprocessed: 0 };
		}
		if (row._id.processed) {
			byKind[kind].processed += row.count;
		} else {
			byKind[kind].unprocessed += row.count;
		}
	}

	// Bulk pipeline counts (ingested, triaged by type, extracted, news,
	// skipped, failed, waiting). A failure here must not hide the rest.
	let pipeline: unknown = null;
	try {
		const { pipelineCounts } = await import("@updatenight/scraper");
		pipeline = await pipelineCounts({ Entry, News, RawSource, ScrapeJob });
	} catch {
		pipeline = null;
	}

	return c.json({
		pipeline,
		rawSources: byKind,
		candidates: Object.fromEntries(
			candidateStats.map((r: { _id: string; count: number }) => [
				r._id,
				r.count,
			])
		),
		entries: Object.fromEntries(
			entryStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		),
		news: Object.fromEntries(
			newsStats.map((r: { _id: string; count: number }) => [r._id, r.count])
		),
		recentJobs,
	});
});

admin.post("/scrape/github-test", async (c) => {
	try {
		const { discoverGitHubStars } = await import("@updatenight/scraper");
		const { connectMongo, RawSource, ScrapeJob, Candidate } = await import(
			"@updatenight/db"
		);
		await connectMongo();

		const candidates = await discoverGitHubStars(1);
		if (candidates.length === 0) {
			return c.json({ error: "No GitHub stars found" }, 404);
		}
		const pick = candidates[0];

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "github",
			inputSize: 1,
			extractedCount: 0,
			errors: [],
		});

		await RawSource.findOneAndUpdate(
			{ kind: "github", url: pick.url },
			{
				$setOnInsert: {
					kind: "github",
					ref: job._id.toString(),
					url: pick.url,
					rawText: pick.rawText,
					processed: false,
				},
			},
			{ upsert: true }
		);

		const { runJob } = await import("@updatenight/scraper");
		await runJob(job._id.toString());

		const updatedJob = await ScrapeJob.findById(job._id).lean();
		const candidate = await Candidate.findOne({ jobId: job._id }).lean();

		return c.json({ jobId: job._id, job: updatedJob, candidate });
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : String(err) },
			500
		);
	}
});

admin.get("/users", async (c) => {
	// Users are managed by Better-Auth in the users collection
	// This is a read-only endpoint
	const { User } = await import("@updatenight/db");
	const q = c.req.query("q");
	const filter = q ? { email: { $regex: q, $options: "i" } } : {};
	const users = await User.find(filter)
		.select("-password")
		.sort({ createdAt: -1 })
		.limit(100)
		.lean();
	return c.json(users);
});

// ---------------------------------------------------------------------------
// Entry bulk operations
// ---------------------------------------------------------------------------

admin.post(
	"/entries/bulk-publish",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Entry } = await import("@updatenight/db");
		const { processEntryById } = await import("@updatenight/ai");
		const { ids } = c.req.valid("json");
		const components = await Entry.find({
			_id: { $in: ids },
			kind: "component",
		})
			.select("parentLibraryId componentPreview")
			.lean();
		const parentIds = [
			...new Map(
				components.map((item) => [
					item.parentLibraryId?.toString(),
					item.parentLibraryId,
				])
			).values(),
		].filter(Boolean);
		if (parentIds.length > 0) {
			const publishedParentCount = await Entry.countDocuments({
				_id: { $in: parentIds },
				kind: "component-library",
				status: "published",
			});
			if (publishedParentCount !== parentIds.length) {
				return c.json(
					{ error: "Publish each component library before its components" },
					400
				);
			}
		}
		const componentsMissingPreview = components.filter(
			(component) =>
				!componentPreviewSchema.safeParse(component.componentPreview).success
		).length;
		if (componentsMissingPreview > 0) {
			return c.json(
				{
					error: `${componentsMissingPreview} selected component${componentsMissingPreview === 1 ? " needs" : "s need"} a live demo or preview image/video before publishing`,
				},
				400
			);
		}
		await Entry.updateMany(
			{ _id: { $in: ids } },
			{ status: "published", publishedAt: new Date() }
		);
		notifyEntriesPublished(ids).catch(() => {
			/* fire-and-forget, off unless INDEXNOW_ENABLED */
		});
		for (const id of ids) {
			processEntryById(id).catch(() => {
				/* fire-and-forget */
			});
		}
		return c.json({ ok: true });
	}
);

admin.post(
	"/entries/bulk-archive",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Entry } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Entry.updateMany({ _id: { $in: ids } }, { status: "archived" });
		const libraries = await Entry.find({
			_id: { $in: ids },
			kind: "component-library",
		})
			.select("_id")
			.lean();
		if (libraries.length > 0) {
			await Entry.updateMany(
				{
					kind: "component",
					parentLibraryId: { $in: libraries.map((item) => item._id) },
				},
				{ $set: { status: "archived" } }
			);
		}
		return c.json({ ok: true });
	}
);

admin.post(
	"/entries/bulk-hard-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Entry, Save, Sponsorship, News } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Promise.all([
			Entry.deleteMany({ _id: { $in: ids } }),
			Save.deleteMany({ entryId: { $in: ids } }),
			Sponsorship.deleteMany({ entryId: { $in: ids } }),
			News.updateMany(
				{ entries: { $in: ids } },
				{ $pull: { entries: { $in: ids } } }
			),
		]);
		return c.json({ ok: true });
	}
);

admin.post(
	"/entries/bulk-process",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { processEntryById } = await import("@updatenight/ai");
		const { ids } = c.req.valid("json");
		for (const id of ids) {
			processEntryById(id)
				.then((r) => {
					if (!r.ok) {
						console.error(`[admin] processEntryById ${id} failed:`, r.error);
					}
				})
				.catch((err) => {
					console.error(`[admin] processEntryById ${id} threw:`, err);
				});
		}
		return c.json({ ok: true });
	}
);

admin.post("/entries/:id/process", async (c) => {
	const { processEntryById } = await import("@updatenight/ai");
	const id = c.req.param("id");
	processEntryById(id)
		.then((r) => {
			if (!r.ok) {
				console.error(`[admin] processEntryById ${id} failed:`, r.error);
			}
		})
		.catch((err) => {
			console.error(`[admin] processEntryById ${id} threw:`, err);
		});
	return c.json({ ok: true });
});

admin.get("/entries/:id/update-requests", async (c) => {
	const { UpdateRequest } = await import("@updatenight/db");
	const id = c.req.param("id");
	const requests = await UpdateRequest.find({ entryId: id })
		.sort({ createdAt: -1 })
		.lean();
	return c.json(requests);
});

admin.patch(
	"/entries/:id/update-requests/:reqId",
	zValidator("json", z.object({ status: z.enum(["resolved", "dismissed"]) })),
	async (c) => {
		const { UpdateRequest } = await import("@updatenight/db");
		const reqId = c.req.param("reqId");
		const { status } = c.req.valid("json");
		const req = await UpdateRequest.findByIdAndUpdate(
			reqId,
			{ status },
			{ new: true }
		);
		if (!req) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(req);
	}
);

// ---------------------------------------------------------------------------
// News bulk operations
// ---------------------------------------------------------------------------

admin.post(
	"/news/bulk-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { News } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await News.deleteMany({ _id: { $in: ids } });
		return c.json({ ok: true });
	}
);

admin.post(
	"/news/bulk-publish",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { News } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await News.updateMany({ _id: { $in: ids } }, { status: "published" });
		notifyNewsPublished().catch(() => {
			/* fire-and-forget, off unless INDEXNOW_ENABLED */
		});
		return c.json({ ok: true });
	}
);

admin.post(
	"/news/bulk-process",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { processNewsById } = await import("@updatenight/ai");
		const { ids } = c.req.valid("json");
		for (const id of ids) {
			processNewsById(id)
				.then((r) => {
					if (!r.ok) {
						console.error(`[admin] processNewsById ${id} failed:`, r.error);
					}
				})
				.catch((err) => {
					console.error(`[admin] processNewsById ${id} threw:`, err);
				});
		}
		return c.json({ ok: true });
	}
);

admin.post("/news/:id/process", async (c) => {
	const { processNewsById } = await import("@updatenight/ai");
	const id = c.req.param("id");
	processNewsById(id)
		.then((r) => {
			if (!r.ok) {
				console.error(`[admin] processNewsById ${id} failed:`, r.error);
			}
		})
		.catch((err) => {
			console.error(`[admin] processNewsById ${id} threw:`, err);
		});
	return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Admin users management
// ---------------------------------------------------------------------------

admin.post(
	"/users/bulk-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { AuditLog } = await import("@updatenight/db");
		const actor = c.get("user") as { id: string };
		const { ids } = c.req.valid("json");
		const headers = c.req.raw.headers;
		await Promise.all(
			ids.map(async (userId) => {
				await auth.api.removeUser({ body: { userId }, headers });
				await AuditLog.create({
					actorId: actor.id,
					action: "user.delete",
					targetId: userId,
				});
			})
		);
		return c.json({ ok: true });
	}
);

admin.post(
	"/users/bulk-unban",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { AuditLog } = await import("@updatenight/db");
		const actor = c.get("user") as { id: string };
		const { ids } = c.req.valid("json");
		const headers = c.req.raw.headers;
		await Promise.all(
			ids.map(async (userId) => {
				await auth.api.unbanUser({ body: { userId }, headers });
				await AuditLog.create({
					actorId: actor.id,
					action: "user.unban",
					targetId: userId,
				});
			})
		);
		return c.json({ ok: true });
	}
);

admin.post(
	"/users",
	zValidator(
		"json",
		z.object({
			email: z.string().email(),
			password: z.string().min(8),
			name: z.string().min(1),
			role: z.string().default("user"),
		})
	),
	async (c) => {
		const body = c.req.valid("json");
		const headers = c.req.raw.headers;
		// biome-ignore lint/suspicious/noExplicitAny: role string not narrowed to union
		const result = await (auth.api as any).createUser({ body, headers });
		return c.json(result, 201);
	}
);

admin.patch(
	"/users/:id/role",
	zValidator("json", z.object({ role: z.string() })),
	async (c) => {
		const { AuditLog } = await import("@updatenight/db");
		const actor = c.get("user") as { id: string };
		const userId = c.req.param("id");
		const { role } = c.req.valid("json");
		const headers = c.req.raw.headers;
		// biome-ignore lint/suspicious/noExplicitAny: better-auth admin plugin type
		const result = await (auth.api as any).setRole({
			body: { userId, role },
			headers,
		});
		await AuditLog.create({
			actorId: actor.id,
			action: "user.setRole",
			targetId: userId,
			// biome-ignore lint/suspicious/noExplicitAny: meta is untyped mixed
			meta: { role } as any,
		});
		return c.json(result);
	}
);

admin.post(
	"/users/:id/ban",
	zValidator(
		"json",
		z.object({
			reason: z.string().optional(),
			expiresInDays: z.number().optional(),
		})
	),
	async (c) => {
		const { AuditLog } = await import("@updatenight/db");
		const actor = c.get("user") as { id: string };
		const userId = c.req.param("id");
		const body = c.req.valid("json");
		const headers = c.req.raw.headers;
		await auth.api.banUser({
			body: {
				userId,
				banReason: body.reason,
				banExpiresIn: body.expiresInDays
					? body.expiresInDays * 86_400
					: undefined,
			},
			headers,
		});
		await AuditLog.create({
			actorId: actor.id,
			action: "user.ban",
			targetId: userId,
		});
		return c.json({ ok: true });
	}
);

admin.post("/users/:id/unban", async (c) => {
	const { AuditLog } = await import("@updatenight/db");
	const actor = c.get("user") as { id: string };
	const userId = c.req.param("id");
	const headers = c.req.raw.headers;
	await auth.api.unbanUser({ body: { userId }, headers });
	await AuditLog.create({
		actorId: actor.id,
		action: "user.unban",
		targetId: userId,
	});
	return c.json({ ok: true });
});

admin.post("/users/:id/revoke-sessions", async (c) => {
	const { AuditLog } = await import("@updatenight/db");
	const actor = c.get("user") as { id: string };
	const userId = c.req.param("id");
	const headers = c.req.raw.headers;
	await auth.api.revokeUserSessions({ body: { userId }, headers });
	await AuditLog.create({
		actorId: actor.id,
		action: "user.revokeSessions",
		targetId: userId,
	});
	return c.json({ ok: true });
});

admin.delete("/users/:id", async (c) => {
	const { AuditLog } = await import("@updatenight/db");
	const actor = c.get("user") as { id: string };
	const userId = c.req.param("id");
	const headers = c.req.raw.headers;
	await auth.api.removeUser({ body: { userId }, headers });
	await AuditLog.create({
		actorId: actor.id,
		action: "user.delete",
		targetId: userId,
	});
	return c.json({ ok: true });
});

admin.get("/users/:id/sessions", async (c) => {
	const userId = c.req.param("id");
	const headers = c.req.raw.headers;
	const result = await auth.api.listUserSessions({ body: { userId }, headers });
	// biome-ignore lint/suspicious/noExplicitAny: better-auth result type
	return c.json((result as any)?.sessions ?? []);
});

admin.delete("/users/:id/sessions/:sessionId", async (c) => {
	const sessionId = c.req.param("sessionId");
	const headers = c.req.raw.headers;
	await auth.api.revokeUserSession({
		body: { sessionToken: sessionId },
		headers,
	});
	return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Brand claims
// ---------------------------------------------------------------------------

admin.get("/brand-claims", async (c) => {
	const { BrandClaim, Brand } = await import("@updatenight/db");
	const claims = await BrandClaim.find({}).sort({ createdAt: -1 }).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const brandIds = claims.map((cl: any) => cl.brandId);
	const brands = await Brand.find({ _id: { $in: brandIds } })
		.select("name slug")
		.lean();
	const brandMap = Object.fromEntries(
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		brands.map((b: any) => [b._id.toString(), b])
	);
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const result = claims.map((cl: any) => ({
		...cl,
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		brand: brandMap[(cl.brandId as any)?.toString()] ?? null,
	}));
	return c.json(result);
});

admin.post("/brand-claims/:id/approve", async (c) => {
	const { BrandClaim, Brand } = await import("@updatenight/db");
	const id = c.req.param("id");
	const claim = await BrandClaim.findById(id);
	if (!claim) {
		return c.json({ error: "Not found" }, 404);
	}
	if (claim.status !== "pending") {
		return c.json({ error: "Claim is not pending" }, 409);
	}
	const member = await assertOrgMember(claim.userId, claim.orgId);
	if (!(member && ["owner", "admin"].includes(member.role))) {
		return c.json(
			{ error: "Claimant no longer manages this organization" },
			403
		);
	}
	// A conditional ownership write prevents historical competing claims from
	// transferring a publisher that has already been assigned.
	const brand = await Brand.findOneAndUpdate(
		{ _id: claim.brandId, orgId: null },
		{ orgId: claim.orgId, verified: true },
		{ new: true }
	);
	if (!brand) {
		return c.json({ error: "Publisher is missing or already claimed" }, 409);
	}
	await BrandClaim.findOneAndUpdate(
		{ _id: id, status: "pending" },
		{ status: "approved" }
	);
	return c.json({ ok: true });
});

admin.post("/brand-claims/:id/reject", async (c) => {
	const { BrandClaim } = await import("@updatenight/db");
	const id = c.req.param("id");
	const claim = await BrandClaim.findByIdAndUpdate(
		id,
		{ status: "rejected" },
		{ new: true }
	);
	if (!claim) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(claim);
});

// ---------------------------------------------------------------------------
// Admin brands
// ---------------------------------------------------------------------------

admin.post(
	"/brands/bulk-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Brand } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Brand.deleteMany({ _id: { $in: ids } });
		return c.json({ ok: true });
	}
);

admin.post(
	"/brands/bulk-verify",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Brand } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Brand.updateMany({ _id: { $in: ids } }, { verified: true });
		return c.json({ ok: true });
	}
);

admin.get("/brands", async (c) => {
	const { Brand, Entry } = await import("@updatenight/db");
	const brands = await Brand.find({}).sort({ createdAt: -1 }).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const brandIds = brands.map((b: any) => b._id);
	const counts = await Entry.aggregate([
		{ $match: { brandId: { $in: brandIds } } },
		{ $group: { _id: "$brandId", count: { $sum: 1 } } },
	]);
	const countMap = Object.fromEntries(
		// biome-ignore lint/suspicious/noExplicitAny: aggregate result
		counts.map((r: any) => [r._id?.toString(), r.count])
	);
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const result = brands.map((b: any) => ({
		...b,
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		entryCount: countMap[(b._id as any)?.toString()] ?? 0,
	}));
	return c.json(result);
});

admin.patch("/brands/:id", async (c) => {
	const { Brand } = await import("@updatenight/db");
	const id = c.req.param("id");
	if (!Brand.base.isValidObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const body = await c.req.json();
	const brand = await Brand.findByIdAndUpdate(id, body, {
		new: true,
	});
	if (!brand) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(brand);
});

admin.delete("/brands/:id", async (c) => {
	const { Brand } = await import("@updatenight/db");
	const id = c.req.param("id");
	if (!Brand.base.isValidObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	await Brand.findByIdAndDelete(id);
	return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Admin sponsorships
// ---------------------------------------------------------------------------

// After an admin changed sponsorships by hand, the sponsor fields of their
// entries follow from what runs now.
async function syncSponsoredEntriesOf(ids: string[]): Promise<void> {
	const { Sponsorship } = await import("@updatenight/db");
	const { syncSponsoredEntry } = await import(
		"@updatenight/payments/sponsored-entries"
	);
	const rows = (await Sponsorship.find(
		{ _id: { $in: ids } },
		{ entryId: 1 }
	).lean()) as { entryId?: unknown }[];
	const entryIds = new Set(
		rows.filter((row) => row.entryId).map((row) => String(row.entryId))
	);
	for (const entryId of entryIds) {
		await syncSponsoredEntry(entryId);
	}
}

admin.get("/sponsorships", async (c) => {
	const { Sponsorship } = await import("@updatenight/db");
	const sponsorships = await Sponsorship.find({})
		.sort({ createdAt: -1 })
		.lean();
	return c.json(sponsorships);
});

admin.post(
	"/sponsorships/bulk-approve",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Sponsorship } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Sponsorship.updateMany({ _id: { $in: ids } }, { status: "active" });
		await syncSponsoredEntriesOf(ids);
		return c.json({ ok: true });
	}
);

admin.post(
	"/sponsorships/bulk-cancel",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Sponsorship } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Sponsorship.updateMany({ _id: { $in: ids } }, { status: "canceled" });
		await syncSponsoredEntriesOf(ids);
		return c.json({ ok: true });
	}
);

// ---------------------------------------------------------------------------
// Scrape operations
// ---------------------------------------------------------------------------

admin.post(
	"/scrape/component-library",
	zValidator("json", componentLibraryImportSchema),
	async (c) => {
		const input = c.req.valid("json");
		const { assertPublicHttpsUrl } = await import("@updatenight/scraper");
		try {
			await assertPublicHttpsUrl(input.componentsUrl);
			if (input.homepageUrl) {
				await assertPublicHttpsUrl(input.homepageUrl);
			}
			if (input.repoUrl) {
				await assertPublicHttpsUrl(input.repoUrl);
			}
		} catch (error) {
			return c.json(
				{
					error:
						error instanceof Error
							? error.message
							: "Component library URLs must be public HTTPS URLs",
				},
				400
			);
		}

		const { connectMongo, RawSource, ScrapeJob } = await import(
			"@updatenight/db"
		);
		await connectMongo();
		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "component-library",
			inputSize: 1,
			extractedCount: 0,
			errors: [],
		});
		const source = await RawSource.findOneAndUpdate(
			{ kind: "component-library", url: input.componentsUrl },
			{
				$set: {
					ref: job._id.toString(),
					rawPayload: {
						name: input.name,
						homepageUrl: input.homepageUrl,
						repoUrl: input.repoUrl,
					},
					processed: false,
				},
				$setOnInsert: {
					kind: "component-library",
					url: input.componentsUrl,
				},
			},
			{ upsert: true, new: true }
		);
		if (!source) {
			throw new Error("Unable to queue component library source");
		}

		const jobId = job._id.toString();
		const sourceId = source._id.toString();
		import("@updatenight/scraper")
			.then(({ runComponentLibraryImport }) =>
				runComponentLibraryImport(jobId, sourceId)
			)
			.catch(async (error: unknown) => {
				const failedJob = await ScrapeJob.findById(jobId);
				if (!failedJob) {
					return;
				}
				failedJob.status = "failed";
				failedJob.completedAt = new Date();
				failedJob.errors = [
					...failedJob.errors,
					error instanceof Error ? error.message : String(error),
				];
				await failedJob.save();
			});

		return c.json({ jobId });
	}
);

admin.post(
	"/scrape/github-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { runGithubImport } = await import("@updatenight/scraper");
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "github",
			inputSize: count,
			extractedCount: 0,
			errors: [],
		});
		const jobId = job._id.toString();

		runGithubImport(jobId, count).catch(() => {
			/* fire-and-forget — errors are recorded on the job */
		});

		return c.json({ jobId });
	}
);

admin.post("/scrape/github-trigger", async (c) => {
	const { ingestGithubStars, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	const result = await ingestGithubStars();
	const jobId = await claimAndRun("github");
	return c.json({ jobId, total: result.messages, newUrls: result.inserted });
});

admin.post(
	"/scrape/discord-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { runDiscordImport } = await import("@updatenight/scraper");
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "discord",
			inputSize: count,
			extractedCount: 0,
			errors: [],
		});
		const jobId = job._id.toString();

		runDiscordImport(jobId, count).catch(() => {
			/* fire-and-forget — errors are recorded on the job */
		});

		return c.json({ jobId });
	}
);

admin.post("/scrape/discord-trigger", async (c) => {
	const { ingestAllDiscordChannels, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	await ingestAllDiscordChannels();
	const jobId = await claimAndRun("discord");
	return c.json({ jobId });
});

admin.post(
	"/scrape/telegram-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { runTelegramImport } = await import("@updatenight/scraper");
		const { connectMongo, ScrapeJob } = await import("@updatenight/db");
		await connectMongo();

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "telegram",
			inputSize: count,
			extractedCount: 0,
			errors: [],
		});
		const jobId = job._id.toString();

		runTelegramImport(jobId, count).catch(() => {
			/* fire-and-forget — errors are recorded on the job */
		});

		return c.json({ jobId });
	}
);

admin.post("/scrape/telegram-trigger", async (c) => {
	const { ingestTelegramPosts, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	// Everything the relay holds (90 days); ingest is idempotent.
	await ingestTelegramPosts();
	const jobId = await claimAndRun("telegram");
	return c.json({ jobId });
});

admin.post(
	"/scrape/text-paste",
	zValidator("json", z.object({ text: z.string().min(1) })),
	async (c) => {
		const { text } = c.req.valid("json");
		const { connectMongo, RawSource, ScrapeJob } = await import(
			"@updatenight/db"
		);
		const { runJob } = await import("@updatenight/scraper");
		await connectMongo();

		const URL_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
		const urls = Array.from(new Set(text.match(URL_RE) ?? []));

		const job = await ScrapeJob.create({
			status: "queued",
			sourceKind: "manual",
			inputSize: urls.length,
			extractedCount: 0,
			errors: [],
		});

		let newCount = 0;
		for (const url of urls) {
			const result = await RawSource.findOneAndUpdate(
				{ url },
				{
					$setOnInsert: {
						kind: "manual",
						ref: job._id.toString(),
						url,
						rawText: "",
						processed: false,
					},
				},
				{ upsert: true, new: false }
			);
			if (!result) {
				newCount++;
			}
		}

		runJob(job._id.toString()).catch(() => {
			/* fire-and-forget */
		});

		return c.json({ jobId: job._id, urlCount: urls.length, newCount });
	}
);

admin.get("/scrape/image-backfill/stats", async (c) => {
	const { Entry } = await import("@updatenight/db");
	const [total, missingOg, missingShot] = await Promise.all([
		Entry.countDocuments({}),
		Entry.countDocuments({ ogImage: { $in: [null, ""] } }),
		Entry.countDocuments({ "screenshots.0": { $exists: false } }),
	]);
	return c.json({ total, missingOg, missingShot });
});

admin.post(
	"/scrape/image-backfill",
	zValidator(
		"json",
		z.object({ limit: z.number().int().positive().default(20) })
	),
	async (c) => {
		const { limit } = c.req.valid("json");
		const { backfillImages } = await import("@updatenight/scraper");
		const result = await backfillImages(limit);
		return c.json(result);
	}
);

admin.post(
	"/scrape/raw-sources/purge",
	zValidator(
		"json",
		z.object({
			kind: z.string().default("all"),
			processed: z.string().default("all"),
		})
	),
	async (c) => {
		const { connectMongo, RawSource } = await import("@updatenight/db");
		await connectMongo();
		const { kind, processed } = c.req.valid("json");
		const filter: Record<string, unknown> = {};
		if (kind !== "all") {
			filter.kind = kind;
		}
		if (processed !== "all") {
			filter.processed = processed === "true";
		}
		const result = await RawSource.deleteMany(filter);
		return c.json({ ok: true, deleted: result.deletedCount });
	}
);

// Deals campaigns and deals: /campaigns, /deals (behind the guard above).
admin.route("/", adminDeals);
admin.route("/", adminAutoScrape);

export { admin };
