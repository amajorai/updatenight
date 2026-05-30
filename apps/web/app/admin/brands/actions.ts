"use server";

import { serverFetch } from "@/src/lib/server-api";

interface BrandInput {
	description: string;
	name: string;
	slug: string;
	verified: boolean;
	website: string;
}

interface BrandRow {
	_id: string;
	createdAt?: string;
	description?: string;
	entryCount: number;
	logo?: string;
	name: string;
	slug: string;
	verified: boolean;
	website?: string;
}

export async function fetchAdminBrandsAction(): Promise<BrandRow[]> {
	try {
		return await serverFetch<BrandRow[]>("/api/admin/brands");
	} catch {
		return [];
	}
}

export async function createBrandAction(
	data: BrandInput
): Promise<{ error?: string; ok: boolean }> {
	try {
		await serverFetch("/api/brands", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Create failed",
		};
	}
}

export async function updateBrandAction(
	id: string,
	data: Partial<BrandInput>
): Promise<{ error?: string; ok: boolean }> {
	try {
		await serverFetch(`/api/admin/brands/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(data),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Update failed",
		};
	}
}

export async function deleteBrandAction(
	id: string
): Promise<{ error?: string; ok: boolean }> {
	try {
		await serverFetch(`/api/admin/brands/${id}`, {
			method: "DELETE",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Delete failed",
		};
	}
}

export async function bulkDeleteBrandsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/brands/bulk-delete", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk delete failed",
		};
	}
}

export async function bulkVerifyBrandsAction(
	ids: string[]
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch("/api/admin/brands/bulk-verify", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ids }),
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Bulk verify failed",
		};
	}
}
