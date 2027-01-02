"use server";

import {
	type ActionResult,
	fetchListOrEmpty,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

export interface NewsRow {
	_id: string;
	aiModel?: string | null;
	aiProcessed: boolean | "processing";
	aiProcessedAt?: string | null;
	category?: string | null;
	createdAt: string;
	postedAt: string;
	sentiment?: string | null;
	sourceKind?: string;
	sourceName: string;
	sourceUrl: string;
	status: string;
	summary: string;
	title: string;
	topics: string[];
}

export interface NewsInput {
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	status: "draft" | "published";
	summary: string;
	title: string;
	topics: string;
}

export async function fetchAdminNews(search?: string): Promise<NewsRow[]> {
	return await fetchListOrEmpty<NewsRow>(
		`/api/admin/news${search ? `?q=${encodeURIComponent(search)}` : ""}`
	);
}

export async function createNewsAction(data: NewsInput): Promise<ActionResult> {
	return await runAction("Failed to create", () =>
		sendJson("/api/admin/news", "POST", data)
	);
}

export async function updateNewsAction(
	id: string,
	data: Partial<NewsInput>
): Promise<ActionResult> {
	return await runAction(
		"The story was not saved. Check what you typed, then try again.",
		() => sendJson(`/api/admin/news/${id}`, "PATCH", data)
	);
}

export async function publishNewsAction(id: string): Promise<ActionResult> {
	return await runAction("Failed to publish", () =>
		sendJson(`/api/admin/news/${id}`, "PATCH", { status: "published" })
	);
}

export async function unpublishNewsAction(id: string): Promise<ActionResult> {
	return await runAction("Failed to unpublish", () =>
		sendJson(`/api/admin/news/${id}`, "PATCH", { status: "draft" })
	);
}

export async function deleteNewsAction(id: string): Promise<ActionResult> {
	return await runAction("Failed to delete", () =>
		serverFetch(`/api/admin/news/${id}`, { method: "DELETE" })
	);
}

export async function bulkDeleteNewsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Failed to delete", () =>
		sendJson("/api/admin/news/bulk-delete", "POST", { ids })
	);
}

export async function bulkPublishNewsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Failed", () =>
		sendJson("/api/admin/news/bulk-publish", "POST", { ids })
	);
}

export async function processNewsAction(id: string): Promise<ActionResult> {
	return await runAction("Process failed", () =>
		serverFetch(`/api/admin/news/${id}/process`, { method: "POST" })
	);
}

export async function bulkProcessNewsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Process failed", () =>
		sendJson("/api/admin/news/bulk-process", "POST", { ids })
	);
}
