// The finds of the scraper that wait for a yes or a no.
// Mounted in admin.ts, behind its guard: admins only.

import { Hono } from "hono";
import { tagsSchema } from "../lib/admin-content-schemas.ts";
import { duplicateAnswer } from "../lib/admin-entry-duplicate.ts";
import type { AppEnv } from "../types.ts";

const admin = new Hono<AppEnv>();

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
	const { findDuplicateEntry } = await import("@updatenight/db");
	const same = await findDuplicateEntry({
		kind: candidate.kind,
		name: candidate.name,
		homepageUrl: candidate.homepageUrl,
		repoUrl: raw.repoUrl,
	});
	if (same) {
		return c.json(duplicateAnswer(same), 409);
	}
	// biome-ignore lint/suspicious/noExplicitAny: mongoose create type
	let entry: any = null;
	try {
		entry = await Entry.create({
			...raw,
			tags: tagsSchema.catch([]).parse(raw.tags),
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

export { admin as adminCandidates };
