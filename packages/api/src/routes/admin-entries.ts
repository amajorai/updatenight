// The directory entries, one at a time: list, add, edit, archive, delete.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import {
	buildComponentEntrySlug,
	isComponentSlug,
} from "@updatenight/types/component-library";
import { Hono } from "hono";
import { duplicateAnswer } from "../lib/admin-entry-duplicate.ts";
import {
	entryCreateSchema,
	entryPatchSchema,
} from "../lib/admin-entry-schemas.ts";
import { notifyEntriesPublished } from "../lib/indexnow-publish.ts";
import type { AppEnv } from "../types.ts";

function canChangeEntryKind(currentKind: string, nextKind: string): boolean {
	const isComponentKind = (kind: string) =>
		kind === "component" || kind === "component-library";
	return (
		currentKind === nextKind ||
		!(isComponentKind(currentKind) || isComponentKind(nextKind))
	);
}

const admin = new Hono<AppEnv>();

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
	// The same product under another address or spelling of its name;
	// `?force=1` adds it anyway (it then gets only the keys still free).
	if (c.req.query("force") !== "1") {
		const { findDuplicateEntry } = await import("@updatenight/db");
		const same = await findDuplicateEntry(entryValues);
		if (same) {
			return c.json(duplicateAnswer(same), 409);
		}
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

export { admin as adminEntries };
