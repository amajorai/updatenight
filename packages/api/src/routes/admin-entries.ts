// The directory entries, one at a time: list, add, edit, archive, delete.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import {
	isDedupeKeyConflict,
	isDuplicateKeyError,
} from "@updatenight/db/duplicate-key";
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
import { hardDeleteEntries } from "../lib/entry-hard-delete.ts";
import { notifyEntriesPublished } from "../lib/indexnow-publish.ts";
import { uniqueWrite } from "../lib/unique-write.ts";
import type { AppEnv } from "../types.ts";
import { literal } from "./admin-deals-shared.ts";

function canChangeEntryKind(currentKind: string, nextKind: string): boolean {
	const isComponentKind = (kind: string) =>
		kind === "component" || kind === "component-library";
	return (
		currentKind === nextKind ||
		!(isComponentKind(currentKind) || isComponentKind(nextKind))
	);
}

/**
 * What an edit writes. The texts of the write-up are set one by one, so an
 * edit of one text keeps the others. An emptied repo or docs link is removed.
 */
function entryUpdate(values: Record<string, unknown>, hasBody: boolean) {
	const { body, ...set } = values;
	const unset: Record<string, 1> = {};
	for (const field of ["docsUrl", "repoUrl"]) {
		if (set[field] === "") {
			delete set[field];
			unset[field] = 1;
		}
	}
	if (body && hasBody) {
		for (const [field, text] of Object.entries(body)) {
			set[`body.${field}`] = text;
		}
	} else if (body) {
		set.body = body;
	}
	return Object.keys(unset).length > 0
		? { $set: set, $unset: unset }
		: { $set: set };
}

/** Why a slug is refused: another entry of the kind, or library, has it. */
function slugTaken(kind: string): { error: string } {
	return {
		error:
			kind === "component"
				? "That slug already exists in this library"
				: "An entry with this kind and slug already exists",
	};
}

/** A second entry of the same product is another fault than a taken slug. */
const isSlugConflict = (error: unknown) =>
	isDuplicateKeyError(error) && !isDedupeKeyConflict(error);

interface ComponentFields {
	componentPreview?: unknown;
	componentSlug?: string | null;
	parentLibraryId?: { toString(): string } | null;
	status?: string;
}

/** What an edit of a component page also writes, or why it cannot be saved. */
async function componentValues(
	body: ComponentFields,
	existing: ComponentFields
): Promise<{ error: string } | { values: Record<string, unknown> }> {
	const { Entry } = await import("@updatenight/db");
	const parentLibraryId = (
		body.parentLibraryId ?? existing.parentLibraryId
	)?.toString();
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
		return {
			error: "Component pages need a library, URL-safe slug, and preview",
		};
	}
	const [parentLibrary] = await Entry.find({
		_id: parentLibraryId,
		kind: "component-library",
	})
		.select("_id slug status")
		.limit(1)
		.lean();
	if (!parentLibrary) {
		return { error: "The selected component library was not found" };
	}
	if (
		(body.status ?? existing.status) === "published" &&
		parentLibrary.status !== "published"
	) {
		return { error: "Publish the component library before its components" };
	}
	const parentId = String(parentLibrary._id);
	return {
		values: {
			componentLibrarySlug: parentLibrary.slug,
			componentSlug,
			parentLibraryId: parentId,
			slug: buildComponentEntrySlug(parentId, componentSlug),
		},
	};
}

const admin = new Hono<AppEnv>();

admin.get("/entries", async (c) => {
	const { Entry } = await import("@updatenight/db");
	const status = c.req.query("status");
	const q = c.req.query("q")?.trim();
	const text = { $options: "i", $regex: literal(q ?? "") };
	const filter = {
		...(status ? { status } : {}),
		...(q
			? { $or: [{ name: text }, { slug: text }, { homepageUrl: text }] }
			: {}),
	};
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
		...(body.status === "published" ? { publishedAt: new Date() } : {}),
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
			return c.json(slugTaken(body.kind), 409);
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
	const published =
		body.status === "published" && existing.status !== "published";
	if (published && existing.duplicateOf) {
		return c.json(
			{ error: "This entry was merged into another one. Reload the list." },
			409
		);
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

	const component =
		existing.kind === "component"
			? await componentValues(body, existing)
			: { values: {} };
	if ("error" in component) {
		return c.json({ error: component.error }, 400);
	}
	const patch: Record<string, unknown> = {
		...body,
		...(published ? { publishedAt: new Date() } : {}),
		...component.values,
	};

	const saved = await uniqueWrite(
		() =>
			Entry.findByIdAndUpdate(
				c.req.param("id"),
				entryUpdate(patch, Boolean(existing.body)),
				{ new: true }
			),
		isSlugConflict
	);
	if (saved.taken) {
		return c.json(slugTaken(nextKind), 409);
	}
	const entry = saved.value;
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
	const { Entry, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	const id = c.req.param("id");
	if (!(await Entry.findById(id))) {
		return c.json({ error: "Not found" }, 404);
	}
	const refusal = await hardDeleteEntries([id]);
	if (refusal) {
		return c.json({ error: refusal }, 409);
	}
	await AuditLog.create({
		actorId: user.id,
		action: "entry.delete",
		targetId: id,
	});
	return c.json({ ok: true });
});

export { admin as adminEntries };
