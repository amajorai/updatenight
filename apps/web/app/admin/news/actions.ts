"use server";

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

export async function fetchAdminNews(): Promise<NewsRow[]> {
	try {
		return await serverFetch<NewsRow[]>("/api/admin/news");
	} catch {
		return [];
	}
}

export async function createNewsAction(
	data: NewsInput
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/news", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to create",
		};
	}
}

export async function updateNewsAction(
	id: string,
	data: Partial<NewsInput>
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/news/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to update",
		};
	}
}

export async function publishNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/news/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ status: "published" }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to publish",
		};
	}
}

export async function unpublishNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/news/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ status: "draft" }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to unpublish",
		};
	}
}

export async function deleteNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/news/${id}`, {
			method: "DELETE",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to delete",
		};
	}
}

export async function bulkDeleteNewsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/news/bulk-delete", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Failed to delete",
		};
	}
}

export async function bulkPublishNewsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/news/bulk-publish", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return { ok: false, error: err instanceof Error ? err.message : "Failed" };
	}
}

export async function processNewsAction(
	id: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/news/${id}/process`, {
			method: "POST",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Process failed",
		};
	}
}

export async function bulkProcessNewsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/news/bulk-process", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Process failed",
		};
	}
}
