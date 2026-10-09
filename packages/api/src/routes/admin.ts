import { zValidator } from "@hono/zod-validator";
import { auth } from "@updatenight/auth";
import { Hono } from "hono";
import { z } from "zod";
import { requireRoleMiddleware } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";
import { assertOrgMember } from "./organizations.ts";

const admin = new Hono<AppEnv>();

admin.use("*", requireRoleMiddleware("admin"));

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

admin.post(
	"/entries",
	zValidator(
		"json",
		z.object({
			kind: z.enum(["tool", "skill", "mcp"]),
			slug: z.string().min(1),
			name: z.string().min(1),
			tagline: z.string().min(1),
			description: z.string().default(""),
			homepageUrl: z.string().url(),
			repoUrl: z.string().url().optional(),
			docsUrl: z.string().url().optional(),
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
			sponsored: z.boolean().default(false),
			featured: z.boolean().default(false),
			status: z.enum(["draft", "published", "archived"]).default("draft"),
		})
	),
	async (c) => {
		const { Entry, AuditLog } = await import("@updatenight/db");
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		// biome-ignore lint/suspicious/noExplicitAny: mongoose create type
		let entry: any;
		try {
			entry = await Entry.create({ ...body, source: { kind: "manual" } });
		} catch (err: unknown) {
			if ((err as { code?: number })?.code === 11_000) {
				return c.json(
					{ error: "An entry with this kind and slug already exists" },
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
	}
);

admin.patch("/entries/:id", async (c) => {
	const { Entry, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const body = await c.req.json();
	const entry = await Entry.findByIdAndUpdate(c.req.param("id"), body, {
		new: true,
	});
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	await AuditLog.create({
		actorId: user.id,
		action: "entry.update",
		targetId: entry._id.toString(),
	});
	if (entry.status === "published") {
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
	await Entry.findByIdAndUpdate(
		c.req.param("id"),
		{ status: "archived" },
		{ new: true }
	);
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
	await Promise.all([
		Entry.findByIdAndDelete(id),
		Save.deleteMany({ entryId: id }),
		Sponsorship.deleteMany({ entryId: id }),
		News.updateMany({ entries: id }, { $pull: { entries: id } }),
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

	return c.json({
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
		await Entry.updateMany(
			{ _id: { $in: ids } },
			{ status: "published", publishedAt: new Date() }
		);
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
		return c.json({ ok: true });
	}
);

// ---------------------------------------------------------------------------
// Scrape operations
// ---------------------------------------------------------------------------

admin.post(
	"/scrape/github-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { discoverGitHubStars, runJob } = await import(
			"@updatenight/scraper"
		);
		const { connectMongo, RawSource, ScrapeJob, Entry } = await import(
			"@updatenight/db"
		);
		await connectMongo();

		let discovered: Awaited<ReturnType<typeof discoverGitHubStars>>;
		try {
			discovered = await discoverGitHubStars(count * 3);
		} catch (err) {
			return c.json({
				imported: 0,
				skipped: 0,
				errors: [err instanceof Error ? err.message : String(err)],
				lastUrl: null,
				lastEntry: null,
			});
		}
		let imported = 0;
		let skipped = 0;
		const errors: string[] = [];
		let lastUrl: string | null = null;
		let lastEntry: unknown = null;

		for (const pick of discovered) {
			if (imported >= count) {
				break;
			}
			const existing = await Entry.findOne({ homepageUrl: pick.url }).lean();
			if (existing) {
				skipped++;
				continue;
			}
			try {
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
				await runJob(job._id.toString());
				imported++;
				lastUrl = pick.url;
				lastEntry = await ScrapeJob.findById(job._id).lean();
			} catch (err) {
				errors.push(err instanceof Error ? err.message : String(err));
			}
		}
		return c.json({ imported, skipped, errors, lastUrl, lastEntry });
	}
);

admin.post("/scrape/github-trigger", async (c) => {
	const { discoverGitHubStars, runJob } = await import("@updatenight/scraper");
	const { connectMongo, RawSource, ScrapeJob } = await import(
		"@updatenight/db"
	);
	await connectMongo();

	const discovered = await discoverGitHubStars();
	const job = await ScrapeJob.create({
		status: "queued",
		sourceKind: "github",
		inputSize: discovered.length,
		extractedCount: 0,
		errors: [],
	});

	let newUrls = 0;
	for (const pick of discovered) {
		const result = await RawSource.findOneAndUpdate(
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
			{ upsert: true, new: false }
		);
		if (!result) {
			newUrls++;
		}
	}

	runJob(job._id.toString()).catch(() => {
		/* fire-and-forget */
	});

	return c.json({ jobId: job._id, total: discovered.length, newUrls });
});

admin.post(
	"/scrape/discord-import",
	zValidator("json", z.object({ count: z.number().int().positive() })),
	async (c) => {
		const { count } = c.req.valid("json");
		const { ingestAllDiscordChannels, runOneJob } = await import(
			"@updatenight/scraper"
		);
		await ingestAllDiscordChannels();
		let imported = 0;
		const skipped = 0;
		const errors: string[] = [];
		let lastUrl: string | null = null;
		let lastEntry: unknown = null;

		for (let i = 0; i < count; i++) {
			try {
				const result = await runOneJob("discord");
				if (!result.url) {
					break;
				}
				if (result.errors.length) {
					errors.push(...result.errors);
				}
				imported++;
				lastUrl = result.url;
				// biome-ignore lint/suspicious/noExplicitAny: runner result type
				lastEntry = (result as any).entry ?? null;
			} catch (err) {
				errors.push(err instanceof Error ? err.message : String(err));
			}
		}
		return c.json({ imported, skipped, errors, lastUrl, lastEntry });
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
		const { ingestTelegramPosts, runOneJob } = await import(
			"@updatenight/scraper"
		);
		await ingestTelegramPosts(7);
		const errors: string[] = [];
		let imported = 0;
		let lastUrl: string | null = null;
		let lastEntry: unknown = null;

		for (let i = 0; i < count; i++) {
			try {
				const result = await runOneJob("telegram");
				if (!result.url) {
					break;
				}
				if (result.errors.length) {
					errors.push(...result.errors);
				}
				imported++;
				lastUrl = result.url;
				// biome-ignore lint/suspicious/noExplicitAny: runner result type
				lastEntry = (result as any).entry ?? null;
			} catch (err) {
				errors.push(err instanceof Error ? err.message : String(err));
			}
		}
		return c.json({ imported, errors, lastUrl, lastEntry });
	}
);

admin.post("/scrape/telegram-trigger", async (c) => {
	const { ingestTelegramPosts, claimAndRun } = await import(
		"@updatenight/scraper"
	);
	await ingestTelegramPosts(7);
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

export { admin };
