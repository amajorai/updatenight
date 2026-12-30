"use server";

import { isNotFoundError } from "@/src/lib/api-error";
import { type ActionResult, runAction } from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";
import { UNSORTED } from "./folder-address";
import type { LibraryPages } from "./types";

const OBJECT_ID = /^[a-f\d]{24}$/i;

export interface PagesQuery {
	before?: string | null;
	/** Only the pages in this folder, or UNSORTED for those in none. */
	folderId?: string | null;
	q?: string;
	type?: string | null;
}

/** The query string of GET /api/me/library/items. */
function pagesPath(query: PagesQuery, limit: number): string {
	const params = new URLSearchParams({ limit: String(limit) });
	const q = query.q?.trim();
	if (q) {
		params.set("q", q.slice(0, 200));
	}
	if (query.type) {
		params.set("type", query.type);
	}
	if (query.folderId === UNSORTED) {
		params.set("folderId", "none");
	} else if (query.folderId && OBJECT_ID.test(query.folderId)) {
		params.set("folderId", query.folderId);
	}
	if (query.before && OBJECT_ID.test(query.before)) {
		params.set("before", query.before);
	}
	return `/api/me/library/items?${params}`;
}

/** One page of the viewer's saved pages, or an error the list can show. */
export async function listPagesAction(
	query: PagesQuery
): Promise<(LibraryPages & { ok: true }) | { ok: false; error: string }> {
	try {
		const answer = await serverFetch<LibraryPages>(pagesPath(query, 50));
		return { ok: true, items: answer.items, nextBefore: answer.nextBefore };
	} catch {
		return { ok: false, error: "Could not load your saved pages. Try again." };
	}
}

/**
 * Deletes one of the viewer's saved pages. One that is gone already counts as
 * deleted: another tab did it, or the answer to an earlier try was lost.
 */
export async function deletePageAction(id: string): Promise<ActionResult> {
	if (!OBJECT_ID.test(id)) {
		return { ok: false, error: "This page is not in Saved." };
	}
	return await runAction("Could not delete this page. Try again.", async () => {
		try {
			await serverFetch(`/api/me/library/items/${id}`, { method: "DELETE" });
		} catch (error) {
			if (!isNotFoundError(error)) {
				throw error;
			}
		}
	});
}
