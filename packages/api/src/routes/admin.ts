import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { requireRoleMiddleware } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

const admin = new Hono<AppEnv>();

admin.use("*", requireRoleMiddleware("admin"));

admin.get("/entries", async (c) => {
	const { Entry } = await import("@updatenight/db");
	const status = c.req.query("status");
	const filter = status ? { status } : {};
	const entries = await Entry.find(filter)
		.sort({ createdAt: -1 })
		.limit(100)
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
				() => {
					/* non-fatal */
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
		embedEntry({ _id: entry._id.toString(), ...entry.toObject() }).catch(() => {
			/* non-fatal */
		});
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
	const job = await ScrapeJob.findById(c.req.param("id")).lean();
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

export { admin };
